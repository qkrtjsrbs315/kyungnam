import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import RedirectResponse, Response
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload, undefer

from ..database import get_db
from ..models import GOODS_SIZES, SHOE_SIZES, Brand, Movement, Product, Variant, size_order
from ..schemas import ProductCreate, ProductOut, ProductUpdate, SizesUpdate
from .. import storage

logger = logging.getLogger(__name__)


def _cleanup_image(key: str | None) -> None:
    if key:
        try:
            storage.delete_image(key)
        except Exception:
            # The committed DB pointer is authoritative; don't undo a successful edit.
            logger.warning("Object storage cleanup failed for a superseded product image")

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5MB (프론트에서 리사이즈 후 업로드)

router = APIRouter(prefix="/products", tags=["products"])
# 이미지 조회는 <img src> 로 불러서 Authorization 헤더를 못 붙이므로 인증 없이 공개
image_router = APIRouter(prefix="/products", tags=["products"])


def _product_query():
    return select(Product).options(
        selectinload(Product.variants), selectinload(Product.brand)
    )


@router.get("", response_model=list[ProductOut])
def list_products(category: str | None = None, db: Session = Depends(get_db)):
    q = _product_query().order_by(Product.created_at.desc())
    if category:
        q = q.where(Product.category == category)
    return db.scalars(q).all()


@router.get("/export.xlsx")
def export_excel(db: Session = Depends(get_db)):
    """재고 현황 엑셀 다운로드 - 경남산업_LAGEAR_재고.xlsx 양식.
    품명 | 사이즈 | 대리점가 | 재고 | 판매 수량 | 현재재고(수식) | 재고 가치(수식)"""
    import io as _io
    from datetime import date as _date

    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font

    products = db.scalars(
        _product_query().order_by(Product.category, Product.model, Product.name)
    ).all()

    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    ws.append(["품명", "사이즈", "대리점가", "재고", "판매 수량", "현재재고", "재고 가치"])
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.alignment = Alignment(horizontal="center")

    row = 2
    for p in products:
        label = p.model or p.name
        for i, v in enumerate(sorted(p.variants, key=lambda v: size_order(v.size))):
            size: int | str = int(v.size) if v.size.isdigit() else v.size
            ws.append([
                label if i == 0 else None,
                size,
                p.base_price,
                v.stock,
                None,
                f"=D{row}-E{row}",
                f"=F{row}*C{row}",
            ])
            row += 1

    widths = {"A": 14, "B": 8, "C": 10, "D": 8, "E": 10, "F": 10, "G": 12}
    for col, w in widths.items():
        ws.column_dimensions[col].width = w

    buf = _io.BytesIO()
    wb.save(buf)
    filename = f"kyungnam_stock_{_date.today().strftime('%Y%m%d')}.xlsx"
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.scalar(_product_query().where(Product.id == product_id))
    if not product:
        raise HTTPException(404, "제품을 찾을 수 없습니다.")
    return product


def _allowed_sizes(category: str) -> list[str]:
    return SHOE_SIZES if category == "shoe" else GOODS_SIZES


def _check_sizes(category: str, sizes) -> None:
    unknown = [s for s in sizes if s not in _allowed_sizes(category)]
    if unknown:
        raise HTTPException(422, f"등록할 수 없는 사이즈입니다: {', '.join(unknown)}")


def _update_sizes(db: Session, product: Product, body: SizesUpdate) -> None:
    """커밋은 호출한 쪽에서 한다. 오류가 나면 제품의 다른 수정 내용도 저장되지 않는다."""
    _check_sizes(product.category, body.add)
    # 동시에 처리되는 출고와 재고가 어긋나지 않도록 행을 잠그고 최신 값을 읽는다.
    variants = {
        v.size: v
        for v in db.scalars(
            select(Variant).where(Variant.product_id == product.id).with_for_update()
            .execution_options(populate_existing=True)
        )
    }
    for size in body.add:
        if size not in variants:
            variants[size] = Variant(size=size, stock=0)
            product.variants.append(variants[size])
    for size, delta in body.stock_delta.items():
        if size not in variants:
            raise HTTPException(422, f"{size} 사이즈가 등록되어 있지 않습니다.")
        if variants[size].stock + delta < 0:
            raise HTTPException(409, f"{size} 사이즈의 현재 재고는 {variants[size].stock}개입니다. 새로고침 후 다시 수정해주세요.")
        variants[size].stock += delta
    removing = [variants[s] for s in dict.fromkeys(body.remove) if s in variants]
    # 내역이 있는 사이즈를 지우면 입출고 기록까지 함께 사라지므로 막는다.
    used = set(db.scalars(select(Movement.variant_id).where(Movement.variant_id.in_([v.id for v in removing if v.id]))))
    blocked = [v.size for v in removing if v.stock > 0 or v.id in used]
    if blocked:
        raise HTTPException(409, f"재고나 입출고 내역이 있는 사이즈는 뺄 수 없습니다: {', '.join(blocked)}")
    if len(removing) == len(variants):
        raise HTTPException(422, "사이즈를 하나 이상 남겨주세요.")
    for variant in removing:
        product.variants.remove(variant)


@router.post("", response_model=ProductOut, status_code=201)
def create_product(body: ProductCreate, db: Session = Depends(get_db)):
    if body.brand_id is not None and db.get(Brand, body.brand_id) is None:
        raise HTTPException(422, "존재하지 않는 브랜드입니다.")
    sizes = _allowed_sizes(body.category)
    if body.sizes is not None:
        _check_sizes(body.category, body.sizes)
        sizes = [s for s in sizes if s in body.sizes]
    product = Product(
        category=body.category,
        name=body.name,
        model=body.model,
        color=body.color,
        work_type=body.work_type if body.category == "shoe" else None,
        item_type=body.item_type if body.category == "goods" else None,
        image_url=body.image_url,
        low_stock_threshold=body.low_stock_threshold,
        base_price=body.base_price,
        memo=body.memo,
        brand_id=body.brand_id,
    )
    # 선택한 사이즈만 만든다. 선택이 없으면 카테고리의 전체 사이즈 (초기 재고 반영)
    for size in sizes:
        product.variants.append(Variant(size=size, stock=max(0, int(body.initial_stocks.get(size, 0)))))
    db.add(product)
    db.commit()
    return db.scalar(_product_query().where(Product.id == product.id))


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(product_id: int, body: ProductUpdate, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "제품을 찾을 수 없습니다.")
    if body.brand_id is not None and db.get(Brand, body.brand_id) is None:
        raise HTTPException(422, "존재하지 않는 브랜드입니다.")
    if body.sizes is not None:
        _update_sizes(db, product, body.sizes)
    for field, value in body.model_dump(exclude_unset=True, exclude={"sizes"}).items():
        setattr(product, field, value)
    db.commit()
    return db.scalar(_product_query().where(Product.id == product_id))


@router.delete("/{product_id}", status_code=204)
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "제품을 찾을 수 없습니다.")
    old_key = product.image_object_key
    db.delete(product)
    db.commit()
    _cleanup_image(old_key)


@router.post("/{product_id}/image", response_model=ProductOut)
async def upload_image(product_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload to Neon Object Storage, retaining DB-image support for local setups."""
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "제품을 찾을 수 없습니다.")
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(400, "이미지 파일만 업로드할 수 있습니다.")
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(400, "이미지는 5MB 이하만 업로드할 수 있습니다.")
    old_key = product.image_object_key
    new_key = None
    if storage.enabled():
        try:
            new_key = await run_in_threadpool(storage.upload_image, product_id, data, file.content_type)
        except Exception:
            raise HTTPException(503, "이미지 저장소에 연결할 수 없습니다. 다시 시도해주세요.") from None
    elif old_key:
        raise HTTPException(503, "기존 이미지 저장소 설정을 확인해주세요.")
    product.image_object_key = new_key
    product.image_data = None if new_key else data
    product.image_mime = file.content_type
    try:
        db.commit()
    except Exception:
        db.rollback()
        await run_in_threadpool(_cleanup_image, new_key)
        raise
    await run_in_threadpool(_cleanup_image, old_key)
    return db.scalar(_product_query().where(Product.id == product_id))


@image_router.get("/{product_id}/image")
def get_image(product_id: int, db: Session = Depends(get_db)):
    product = db.scalar(
        select(Product).options(undefer(Product.image_data)).where(Product.id == product_id)
    )
    if not product:
        raise HTTPException(404, "이미지가 없습니다.")
    if product.image_object_key:
        try:
            url = storage.image_url(product.image_object_key)
        except Exception:
            raise HTTPException(503, "이미지 저장소 설정을 확인해주세요.") from None
        return RedirectResponse(url, headers={"Cache-Control": "no-store"})
    if not product.image_data:
        raise HTTPException(404, "이미지가 없습니다.")
    return Response(
        content=product.image_data,
        media_type=product.image_mime or "image/jpeg",
        headers={"Cache-Control": "public, max-age=3600"},
    )


@router.delete("/{product_id}/image", status_code=204)
def delete_image(product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "제품을 찾을 수 없습니다.")
    old_key = product.image_object_key
    product.image_object_key = None
    product.image_data = None
    product.image_mime = None
    db.commit()
    _cleanup_image(old_key)
