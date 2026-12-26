from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .brand_names import brand_name
from .models import size_order


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- 브랜드 ----------
class BrandCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class BrandOut(ORMModel):
    id: int
    name: str

    _display_name = field_validator("name")(brand_name)


# ---------- 거래처 ----------
class ClientCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    contact: str | None = None
    memo: str | None = None


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    contact: str | None = None
    memo: str | None = None


class ClientOut(ORMModel):
    id: int
    name: str
    contact: str | None
    memo: str | None


class ClientPriceSet(BaseModel):
    product_id: int
    unit_price: int = Field(ge=0)


class ClientPriceOut(ORMModel):
    id: int
    product_id: int
    unit_price: int


# ---------- 제품 ----------
class VariantOut(ORMModel):
    id: int
    size: str
    stock: int


class SizesUpdate(BaseModel):
    """취급 사이즈 추가/삭제와 재고 증감. 재고는 동시 수정에 안전하도록 증감분으로 받는다."""

    add: list[str] = Field(default_factory=list)
    remove: list[str] = Field(default_factory=list)
    stock_delta: dict[str, int] = Field(default_factory=dict)  # {"250": 3, "260": -1}


class ProductCreate(BaseModel):
    category: Literal["shoe", "goods"]
    name: str = Field(min_length=1, max_length=200)
    model: str | None = None
    color: str | None = None
    work_type: Literal["light", "normal"] | None = None  # 신발 전용
    item_type: str | None = None  # 용품 전용
    image_url: str | None = None
    low_stock_threshold: int = Field(default=10, ge=0)
    base_price: int | None = Field(default=None, ge=0)  # 대리점가
    memo: str | None = None
    brand_id: int | None = None
    initial_stocks: dict[str, int] = Field(default_factory=dict)  # {"250": 10, ...}
    sizes: list[str] | None = Field(default=None, min_length=1)  # 취급 사이즈 (생략 시 전체)


class ProductUpdate(BaseModel):
    name: str | None = None
    model: str | None = None
    color: str | None = None
    work_type: Literal["light", "normal"] | None = None
    item_type: str | None = None
    image_url: str | None = None
    low_stock_threshold: int | None = Field(default=None, ge=0)
    base_price: int | None = Field(default=None, ge=0)
    memo: str | None = None
    brand_id: int | None = None
    sizes: SizesUpdate | None = None


class ProductOut(ORMModel):
    id: int
    category: str
    name: str
    model: str | None
    color: str | None
    work_type: str | None
    item_type: str | None
    image_url: str | None
    has_image: bool = False  # DB에 업로드 이미지 존재 여부 (GET /products/{id}/image 로 서빙)
    low_stock_threshold: int
    base_price: int | None
    memo: str | None
    brand: BrandOut | None
    variants: list[VariantOut]

    @field_validator("variants")
    @classmethod
    def _sort_sizes(cls, variants: list[VariantOut]) -> list[VariantOut]:
        return sorted(variants, key=lambda v: size_order(v.size))


# ---------- 입출고 ----------
class MovementCreate(BaseModel):
    type: Literal["in", "out", "return"]
    variant_id: int
    qty: int = Field(ge=1)
    client_id: int | None = None
    unit_price: int | None = Field(default=None, ge=0)
    memo: str | None = None


class MovementUpdate(BaseModel):
    """입출고 내역 수정 - 전달된 필드만 반영, 재고는 차이만큼 재계산"""

    type: Literal["in", "out", "return"] | None = None
    variant_id: int | None = None
    qty: int | None = Field(default=None, ge=1)
    client_id: int | None = None
    unit_price: int | None = Field(default=None, ge=0)
    memo: str | None = None


class MovementOut(ORMModel):
    id: int
    type: str
    qty: int
    unit_price: int | None
    memo: str | None
    created_at: datetime
    variant: VariantOut
    client: ClientOut | None
    # 프론트 표시용 부가 정보
    product_id: int | None = None
    product_name: str | None = None
    product_model: str | None = None


# ---------- 통계 ----------
class SalesRow(BaseModel):
    """매출 현황 (기간 × 분류기준별 판매수량/매출액)"""

    period: str  # '2026-08-27' / '2026-W35' / '2026-08'
    key: str  # 제품명 / 사이즈 / 색상
    out_qty: int
    out_amount: int
    return_qty: int
    return_amount: int


class MonthlyRow(BaseModel):
    """월별 입고/출고/반품 수량 (막대그래프용)"""

    month: str  # '2026-08'
    in_qty: int
    out_qty: int
    return_qty: int


class OutboundRow(BaseModel):
    period: str  # '2026-08-27' 또는 '2026-08'
    product_id: int
    product_name: str
    product_model: str | None
    size: str
    qty: int
    brand_name: str | None = None


class ClientSalesRow(BaseModel):
    client_id: int
    client_name: str
    out_qty: int
    return_qty: int
    sales_amount: int  # 출고액 - 반품액


class FlowTotals(BaseModel):
    in_qty: int
    out_qty: int
    return_qty: int


class FlowPeriod(FlowTotals):
    period: str  # '2026-08-27' 또는 '2026-08' (내역이 있는 기간만)


class FlowProduct(FlowTotals):
    product_id: int
    product_name: str
    product_model: str | None
    color: str | None


class FlowSize(FlowTotals):
    size: str


class FlowOut(BaseModel):
    """입출고 그래프용 집계"""

    periods: list[FlowPeriod]
    products: list[FlowProduct]
    sizes: list[FlowSize]


class OverviewRow(FlowTotals):
    """대시보드용 제품별 집계. 금액은 단가가 기록된 건만 합산한다."""

    product_id: int
    out_amount: int
    return_amount: int
    unpriced_qty: int  # 단가가 없어 매출에서 빠진 출고 수량


class OverviewPeriod(OverviewRow):
    period: str


class OverviewClient(BaseModel):
    client_id: int | None
    client_name: str
    product_id: int
    out_qty: int
    sales_amount: int  # 출고액 - 반품액


class OverviewOut(BaseModel):
    periods: list[OverviewPeriod]
    previous: list[OverviewRow]  # 바로 앞의 같은 길이 기간
    today: list[OverviewRow]
    clients: list[OverviewClient]


class ClientProductRow(BaseModel):
    """거래처가 가져간 제품·사이즈별 수량"""

    product_id: int
    product_name: str
    product_model: str | None
    color: str | None
    brand_name: str | None
    size: str
    out_qty: int
    return_qty: int


class DashboardOut(BaseModel):
    total_stock: int
    product_count: int
    low_stock_count: int
    today_movements: int
