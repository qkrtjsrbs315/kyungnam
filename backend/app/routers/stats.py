from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import BigInteger, case, cast, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Brand, Client, Movement, Product, Variant, size_order
from ..brand_names import brand_name
from ..schemas import (
    ClientProductRow, ClientSalesRow, DashboardOut, FlowOut, FlowPeriod, FlowProduct, FlowSize, MonthlyRow, OutboundRow,
    OverviewClient, OverviewOut, OverviewPeriod, OverviewRow, SalesRow,
)

router = APIRouter(prefix="/stats", tags=["stats"])


def _period_expr(db: Session, unit: Literal["daily", "weekly", "monthly"]):
    """KST(한국시간) 기준 기간 문자열 표현식."""
    if db.get_bind().dialect.name == "sqlite":
        fmt = {"daily": "%Y-%m-%d", "weekly": "%Y-W%W", "monthly": "%Y-%m"}[unit]
        return func.strftime(fmt, Movement.created_at, "+9 hours")
    kst = func.timezone("Asia/Seoul", Movement.created_at)
    fmt = {"daily": "YYYY-MM-DD", "weekly": 'IYYY"-W"IW', "monthly": "YYYY-MM"}[unit]
    return func.to_char(kst, fmt)


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(db: Session = Depends(get_db)):
    total_stock = db.scalar(select(func.coalesce(func.sum(Variant.stock), 0))) or 0
    product_count = db.scalar(select(func.count(Product.id))) or 0
    low_stock_count = (
        db.scalar(
            select(func.count(Variant.id))
            .join(Product, Variant.product_id == Product.id)
            .where(Variant.stock <= Product.low_stock_threshold)
        )
        or 0
    )
    today_start = datetime.combine(date.today(), time.min)
    today_movements = (
        db.scalar(select(func.count(Movement.id)).where(Movement.created_at >= today_start)) or 0
    )
    return DashboardOut(
        total_stock=total_stock,
        product_count=product_count,
        low_stock_count=low_stock_count,
        today_movements=today_movements,
    )


@router.get("/monthly", response_model=list[MonthlyRow])
def monthly(months: int = 12, db: Session = Depends(get_db)):
    """월별 입고/출고/반품 총수량 (세로 막대그래프용, 최근 N개월)"""
    since = datetime.combine(date.today().replace(day=1) - timedelta(days=31 * (months - 1)), time.min)
    since = since.replace(day=1)

    month_expr = _period_expr(db, "monthly")

    rows = db.execute(
        select(
            month_expr.label("month"),
            func.coalesce(func.sum(case((Movement.type == "in", Movement.qty), else_=0)), 0),
            func.coalesce(func.sum(case((Movement.type == "out", Movement.qty), else_=0)), 0),
            func.coalesce(func.sum(case((Movement.type == "return", Movement.qty), else_=0)), 0),
        )
        .where(Movement.created_at >= since)
        .group_by("month")
        .order_by(month_expr)
    ).all()
    return [MonthlyRow(month=r[0], in_qty=r[1], out_qty=r[2], return_qty=r[3]) for r in rows]


@router.get("/flow", response_model=FlowOut)
def flow(
    start: date,
    unit: Literal["daily", "monthly"] = "daily",
    end: date | None = None,
    product_id: list[int] | None = Query(default=None),  # 여러 번 보내면 합산한다
    db: Session = Depends(get_db),
):
    """기간별·제품별·사이즈별 입고/출고/반품 수량. start/end 는 한국시간 날짜(양끝 포함)."""
    day = _period_expr(db, "daily")
    filters = [day >= start.isoformat()]
    if end:
        filters.append(day <= end.isoformat())
    if product_id:
        filters.append(Movement.variant_id.in_(select(Variant.id).where(Variant.product_id.in_(product_id))))
    totals = [
        func.coalesce(func.sum(case((Movement.type == kind, Movement.qty), else_=0)), 0).label(f"{kind}_qty")
        for kind in ("in", "out", "return")
    ]
    period = _period_expr(db, unit).label("period")
    periods = db.execute(select(period, *totals).where(*filters).group_by("period").order_by("period")).mappings()
    products = db.execute(
        select(
            Product.id.label("product_id"), Product.name.label("product_name"),
            Product.model.label("product_model"), Product.color, *totals,
        )
        .join(Variant, Movement.variant_id == Variant.id)
        .join(Product, Variant.product_id == Product.id)
        .where(*filters)
        .group_by(Product.id, Product.name, Product.model, Product.color)
        .order_by(Product.id)
    ).mappings()
    sizes = db.execute(
        select(Variant.size, *totals)
        .join(Variant, Movement.variant_id == Variant.id)
        .where(*filters)
        .group_by(Variant.size)
    ).mappings()
    return FlowOut(
        periods=[FlowPeriod(**r) for r in periods],
        products=[FlowProduct(**r) for r in products],
        sizes=sorted((FlowSize(**r) for r in sizes), key=lambda r: size_order(r.size)),
    )


def _year_before(day: date) -> date:
    try:
        return day.replace(year=day.year - 1)
    except ValueError:  # 2월 29일
        return day.replace(year=day.year - 1, day=28)


@router.get("/overview", response_model=OverviewOut)
def overview(start: date, end: date, unit: Literal["daily", "monthly"] = "daily", db: Session = Depends(get_db)):
    """대시보드 집계. 브랜드·제품 필터는 화면에서 바로 바꿀 수 있도록 제품별로 나눠 돌려준다."""
    if end < start:
        raise HTTPException(422, "조회 기간을 확인해주세요.")
    day = _period_expr(db, "daily")
    amount = func.coalesce(cast(Movement.qty, BigInteger) * Movement.unit_price, 0)

    def total(condition, value):
        return func.coalesce(func.sum(case((condition, value), else_=0)), 0)

    is_out, is_return = Movement.type == "out", Movement.type == "return"
    columns = [
        Variant.product_id,
        total(Movement.type == "in", Movement.qty).label("in_qty"), total(is_out, Movement.qty).label("out_qty"),
        total(is_return, Movement.qty).label("return_qty"),
        total(is_out, amount).label("out_amount"), total(is_return, amount).label("return_amount"),
        total(is_out & Movement.unit_price.is_(None), Movement.qty).label("unpriced_qty"),
    ]

    def between(first: date, last: date):
        return day >= first.isoformat(), day <= last.isoformat()

    def by_product(first: date, last: date):
        return db.execute(select(*columns).join(Variant, Movement.variant_id == Variant.id)
                          .where(*between(first, last)).group_by(Variant.product_id)).mappings()

    if unit == "monthly":
        previous = _year_before(start), _year_before(end)
    else:
        length = end - start + timedelta(days=1)
        previous = start - length, end - length
    today = datetime.now(timezone(timedelta(hours=9))).date()
    period = _period_expr(db, unit).label("period")
    periods = db.execute(select(period, *columns).join(Variant, Movement.variant_id == Variant.id)
                         .where(*between(start, end)).group_by("period", Variant.product_id).order_by("period")).mappings()
    clients = db.execute(
        select(Client.id.label("client_id"), func.coalesce(Client.name, "거래처 미지정").label("client_name"), Variant.product_id,
               total(is_out, Movement.qty).label("out_qty"),
               (total(is_out, amount) - total(is_return, amount)).label("sales_amount"))
        .join(Variant, Movement.variant_id == Variant.id).outerjoin(Client, Movement.client_id == Client.id)
        .where(*between(start, end), Movement.type.in_(["out", "return"]))
        .group_by(Client.id, Client.name, Variant.product_id)
    ).mappings()
    return OverviewOut(
        periods=[OverviewPeriod(**r) for r in periods],
        previous=[OverviewRow(**r) for r in by_product(*previous)],
        today=[OverviewRow(**r) for r in by_product(today, today)],
        clients=[OverviewClient(**r) for r in clients],
    )


@router.get("/outbound", response_model=list[OutboundRow])
def outbound(
    period: Literal["daily", "monthly"] = "daily",
    days: int = 30,
    db: Session = Depends(get_db),
    month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
):
    """일별/월별 품목·사이즈별 출고 수량"""
    since = datetime.combine(date.today() - timedelta(days=days if period == "daily" else 365), time.min)
    period_expr = _period_expr(db, period)
    filters = [Movement.type == "out"]
    if month:
        filters.append(_period_expr(db, "monthly") == month)
    else:
        if period == "monthly":
            today = datetime.now(timezone(timedelta(hours=9))).date()
            index = today.year * 12 + today.month - 1 - 11
            since = datetime(index // 12, index % 12 + 1, 1) - timedelta(hours=9)
        filters.append(Movement.created_at >= since)

    rows = db.execute(
        select(
            period_expr.label("period"),
            Product.id,
            Product.name,
            Product.model,
            Variant.size,
            func.sum(Movement.qty).label("qty"),
            Brand.name,
        )
        .join(Variant, Movement.variant_id == Variant.id)
        .join(Product, Variant.product_id == Product.id)
        .outerjoin(Brand, Product.brand_id == Brand.id)
        .where(*filters)
        .group_by("period", Product.id, Product.name, Product.model, Variant.size, Brand.name)
        .order_by(period_expr.desc(), func.sum(Movement.qty).desc(), Product.id, Variant.size)
    ).all()
    return [
        OutboundRow(
            period=r[0], product_id=r[1], product_name=r[2], product_model=r[3], size=r[4], qty=r[5],
            brand_name=brand_name(r[6]) if r[6] else None,
        )
        for r in rows
    ]


@router.get("/sales", response_model=list[SalesRow])
def sales(
    period: Literal["daily", "weekly", "monthly"] = "daily",
    dim: Literal["product", "size", "color"] = "product",
    days: int = 30,
    db: Session = Depends(get_db),
):
    """매출 현황: 기간(일/주/월) × 분류(품목/사이즈/색상)별 판매수량·매출액.
    매출액은 단가가 기록된 출고/반품 건만 합산된다."""
    since = datetime.combine(date.today() - timedelta(days=min(days, 1100)), time.min)
    p = _period_expr(db, period)
    if dim == "product":
        key = func.coalesce(Product.model.concat(" · "), "").concat(Product.name)
    elif dim == "size":
        key = Variant.size
    else:
        key = func.coalesce(Product.color, "미지정")
    amount = func.coalesce(Movement.qty * Movement.unit_price, 0)
    out_amount_sum = func.coalesce(func.sum(case((Movement.type == "out", amount), else_=0)), 0)
    rows = db.execute(
        select(
            p.label("period"),
            key.label("key"),
            func.coalesce(func.sum(case((Movement.type == "out", Movement.qty), else_=0)), 0),
            out_amount_sum,
            func.coalesce(func.sum(case((Movement.type == "return", Movement.qty), else_=0)), 0),
            func.coalesce(func.sum(case((Movement.type == "return", amount), else_=0)), 0),
        )
        .join(Variant, Movement.variant_id == Variant.id)
        .join(Product, Variant.product_id == Product.id)
        .where(Movement.type.in_(["out", "return"]), Movement.created_at >= since)
        .group_by("period", "key")
        .order_by(p.desc(), out_amount_sum.desc())
    ).all()
    return [
        SalesRow(
            period=r[0], key=r[1], out_qty=r[2], out_amount=int(r[3]),
            return_qty=r[4], return_amount=int(r[5]),
        )
        for r in rows
    ]


@router.get("/clients", response_model=list[ClientSalesRow])
def client_sales(days: int = 365, db: Session = Depends(get_db)):
    """거래처별 매출 (출고액 - 반품액)"""
    since = datetime.combine(date.today() - timedelta(days=days), time.min)
    amount = func.coalesce(Movement.qty * Movement.unit_price, 0)
    rows = db.execute(
        select(
            Client.id,
            Client.name,
            func.coalesce(func.sum(case((Movement.type == "out", Movement.qty), else_=0)), 0),
            func.coalesce(func.sum(case((Movement.type == "return", Movement.qty), else_=0)), 0),
            func.coalesce(
                func.sum(
                    case(
                        (Movement.type == "out", amount),
                        (Movement.type == "return", -amount),
                        else_=0,
                    )
                ),
                0,
            ),
        )
        .join(Movement, Movement.client_id == Client.id)
        .where(Movement.created_at >= since, Movement.type.in_(["out", "return"]))
        .group_by(Client.id, Client.name)
        .order_by(Client.name)
    ).all()
    return [
        ClientSalesRow(
            client_id=r[0], client_name=r[1], out_qty=r[2], return_qty=r[3], sales_amount=int(r[4])
        )
        for r in rows
    ]


@router.get("/clients/{client_id}/products", response_model=list[ClientProductRow])
def client_products(
    client_id: int,
    start: date | None = None,
    end: date | None = None,
    db: Session = Depends(get_db),
):
    """거래처가 가져간 제품·사이즈별 출고/반품 수량. start/end 는 한국시간 날짜(양끝 포함)."""
    if not db.get(Client, client_id):
        raise HTTPException(404, "거래처를 찾을 수 없습니다.")
    filters = [Movement.client_id == client_id, Movement.type.in_(["out", "return"])]
    day = _period_expr(db, "daily")
    if start:
        filters.append(day >= start.isoformat())
    if end:
        filters.append(day <= end.isoformat())
    out_qty = func.sum(case((Movement.type == "out", Movement.qty), else_=0))
    return_qty = func.sum(case((Movement.type == "return", Movement.qty), else_=0))
    rows = db.execute(
        select(Product.id, Product.name, Product.model, Product.color, Brand.name, Variant.size, out_qty, return_qty)
        .join(Variant, Movement.variant_id == Variant.id)
        .join(Product, Variant.product_id == Product.id)
        .outerjoin(Brand, Product.brand_id == Brand.id)
        .where(*filters)
        .group_by(Product.id, Product.name, Product.model, Product.color, Brand.name, Variant.size)
        .order_by(Product.id, Variant.size)
    ).all()
    return [
        ClientProductRow(
            product_id=r[0], product_name=r[1], product_model=r[2], color=r[3],
            brand_name=brand_name(r[4]) if r[4] else None, size=r[5], out_qty=r[6], return_qty=r[7],
        )
        for r in rows
    ]
