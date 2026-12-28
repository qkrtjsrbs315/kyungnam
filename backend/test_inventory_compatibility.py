"""Run with: python -m unittest test_inventory_compatibility (isolated SQLite)."""
import os
import unittest
from unittest.mock import patch
from datetime import datetime

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["DATABASE_URL_UNPOOLED"] = "sqlite://"
os.environ["AWS_ENDPOINT_URL_S3"] = ""

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.models import Brand, Client, Product, Variant, Movement
from app.routers import brands, movements, products, stats


class InventoryCompatibility(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        brand = Brand(name="엘에이기어")
        p = Product(category="shoe", name="기존 제품", brand=brand)
        p.variants = [Variant(size="250", stock=12), Variant(size="260", stock=8)]
        other = Product(category="goods", name="기존 용품", variants=[Variant(size="M", stock=3)])
        self.db.add_all([p, other])
        self.db.flush()
        self.product_id, self.brand_id = p.id, brand.id
        for v, qty, kind, when in [
            (p.variants[0], 4, "out", datetime(2026, 8, 31, 15)),
            (p.variants[0], 3, "out", datetime(2026, 9, 10)),
            (p.variants[1], 9, "out", datetime(2026, 9, 11)),
            (p.variants[1], 2, "return", datetime(2026, 9, 12)),
            (p.variants[0], 50, "out", datetime(2026, 8, 31, 14, 59)),
            (p.variants[0], 60, "out", datetime(2026, 9, 30, 15)),
            (other.variants[0], 1, "out", datetime(2026, 9, 12)),
        ]:
            self.db.add(Movement(variant=v, qty=qty, type=kind, created_at=when))
        self.db.commit()
        app = FastAPI()
        for router in [brands.router, movements.router, products.router, stats.router]:
            app.include_router(router)
        app.dependency_overrides[get_db] = lambda: self.db
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.db.close()
        self.engine.dispose()

    def test_old_brand_display_and_duplicate_alias(self):
        self.assertEqual(self.client.get("/brands").json(), [{"id": self.brand_id, "name": "LA기어"}])
        self.assertEqual(self.client.post("/brands", json={"name": " LA기어 "}).status_code, 409)
        self.assertEqual(self.db.get(Brand, self.brand_id).name, "엘에이기어")
        self.assertEqual(self.client.post("/brands", json={"name": "  "}).status_code, 422)

    def test_month_boundary_ranking_and_unassigned_products(self):
        response = self.client.get("/stats/outbound?period=monthly&month=2026-09")
        self.assertEqual(response.status_code, 200, response.text)
        rows = response.json()
        self.assertEqual([r["qty"] for r in rows], [9, 7, 1])
        self.assertEqual([r["brand_name"] for r in rows], ["LA기어", "LA기어", None])
        self.assertTrue(all(r["period"] == "2026-09" for r in rows))
        self.assertEqual(self.client.get("/stats/outbound?month=2026-13").status_code, 422)
        self.assertEqual(self.client.get("/stats/outbound?period=monthly&month=2020-01").json(), [])
        self.assertEqual(self.client.get("/stats/outbound?period=monthly").status_code, 200)

    def test_existing_ids_stock_and_history_survive_brand_edit(self):
        before = [(v.id, v.stock) for v in self.db.scalars(select(Variant))]
        history = [m.id for m in self.db.scalars(select(Movement))]
        new = self.client.post("/brands", json={"name": "새 브랜드"}).json()
        response = self.client.patch(f"/products/{self.product_id}", json={"brand_id": new["id"]})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["brand"]["id"], new["id"])
        self.assertEqual(before, [(v.id, v.stock) for v in self.db.scalars(select(Variant))])
        self.assertEqual(history, [m.id for m in self.db.scalars(select(Movement))])
        self.assertEqual(self.client.patch(f"/products/{self.product_id}", json={"brand_id": 999}).status_code, 422)
        response = self.client.post("/products", json={"category": "goods", "name": "용품", "brand_id": new["id"]})
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["brand"]["id"], new["id"])

    def test_client_products_by_size_and_korean_dates(self):
        a, b = Client(name="거래처A"), Client(name="거래처B")
        variants = {v.size: v for v in self.db.scalars(select(Variant))}
        for client, size, qty, kind, when in [
            (a, "250", 10, "out", datetime(2026, 8, 31, 15)),       # 한국시간 9/1 00:00
            (a, "250", 5, "out", datetime(2026, 9, 30, 14, 59)),    # 한국시간 9/30 23:59
            (a, "250", 2, "return", datetime(2026, 9, 12)),
            (a, "260", 7, "out", datetime(2026, 9, 30, 15)),        # 한국시간 10/1 00:00
            (a, "M", 4, "out", datetime(2026, 9, 12)),
            (a, "M", 99, "in", datetime(2026, 9, 12)),
            (b, "250", 50, "out", datetime(2026, 9, 12)),
        ]:
            self.db.add(Movement(variant=variants[size], client=client, qty=qty, type=kind, created_at=when))
        self.db.commit()
        url = f"/stats/clients/{a.id}/products"
        summary = lambda query="": [(r["size"], r["out_qty"], r["return_qty"]) for r in self.client.get(url + query).json()]
        self.assertEqual(summary(), [("250", 15, 2), ("260", 7, 0), ("M", 4, 0)])
        self.assertEqual(summary("?start=2026-09-01&end=2026-09-30"), [("250", 15, 2), ("M", 4, 0)])
        self.assertEqual(summary("?start=2026-10-01"), [("260", 7, 0)])
        self.assertEqual(self.client.get(url).json()[0]["brand_name"], "LA기어")
        self.assertEqual(self.client.get("/stats/clients/999/products").status_code, 404)
        self.assertEqual(self.client.get(url + "?start=bad").status_code, 422)

    def test_size_edit_is_atomic_and_protects_history(self):
        url = f"/products/{self.product_id}"
        sizes = lambda: [(v["size"], v["stock"]) for v in self.client.get(url).json()["variants"]]
        ok = self.client.patch(url, json={"sizes": {"add": ["240", "255"], "stock_delta": {"255": 4, "250": -2}}})
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(sizes(), [("240", 0), ("250", 10), ("255", 4), ("260", 8)])
        self.assertEqual(self.client.patch(url, json={"sizes": {"remove": ["240"]}}).status_code, 200)
        before = sizes()
        for body, code in [
            ({"remove": ["255"]}, 409),                                  # 재고 있음
            ({"stock_delta": {"260": -8}, "remove": ["260"]}, 409),       # 입출고 내역 있음
            ({"stock_delta": {"250": -11}}, 409), ({"stock_delta": {"300": 1}}, 422), ({"add": ["XL"]}, 422),
        ]:
            response = self.client.patch(url, json={"name": "바뀌면 안 됨", "sizes": body})
            self.assertEqual(response.status_code, code, response.text)
            self.db.rollback()  # 운영에서는 요청마다 세션이 닫히며 롤백된다
        self.assertEqual(sizes(), before)
        self.assertEqual(self.client.get(url).json()["name"], "기존 제품")

    def test_create_with_selected_sizes(self):
        body = {"category": "shoe", "name": "새 제품", "initial_stocks": {"260": 5}}
        created = self.client.post("/products", json={**body, "sizes": ["260", "250"]}).json()
        self.assertEqual([(v["size"], v["stock"]) for v in created["variants"]], [("250", 0), ("260", 5)])
        self.assertEqual(len(self.client.post("/products", json=body).json()["variants"]), 15)
        self.assertEqual(self.client.post("/products", json={**body, "sizes": ["M"]}).status_code, 422)
        self.assertEqual(self.client.post("/products", json={**body, "sizes": []}).status_code, 422)

    def test_overview_for_dashboard(self):
        variant = self.db.get(Product, self.product_id).variants[0]
        client = Client(name="○○건설")
        for qty, kind, price in [(10, "out", 30000), (2, "return", 30000)]:
            self.db.add(Movement(variant=variant, qty=qty, type=kind, unit_price=price, client=client, created_at=datetime(2026, 9, 20)))
        self.db.commit()
        data = self.client.get("/stats/overview?start=2026-09-01&end=2026-09-30").json()
        mine = [r for r in data["periods"] if r["product_id"] == self.product_id]
        self.assertEqual([r["period"] for r in mine], ["2026-09-01", "2026-09-10", "2026-09-11", "2026-09-12", "2026-09-20"])
        self.assertEqual({k: sum(r[k] for r in mine) for k in ("out_qty", "return_qty", "out_amount", "return_amount", "unpriced_qty")},
                         {"out_qty": 26, "return_qty": 4, "out_amount": 300000, "return_amount": 60000, "unpriced_qty": 16})
        self.assertEqual([(r["product_id"], r["out_qty"]) for r in data["previous"]], [(self.product_id, 50)])  # 8/2 ~ 8/31
        self.assertEqual([(c["out_qty"], c["sales_amount"]) for c in data["clients"] if c["client_name"] == "○○건설"], [(10, 240000)])
        self.assertEqual(sum(c["out_qty"] for c in data["clients"] if c["client_id"] is None), 17)
        monthly = self.client.get("/stats/overview?start=2026-08-01&end=2026-10-31&unit=monthly").json()
        self.assertEqual([r["period"] for r in monthly["periods"] if r["product_id"] == self.product_id], ["2026-08", "2026-09", "2026-10"])
        self.assertEqual(self.client.get("/stats/overview?start=2028-02-29&end=2028-02-29&unit=monthly").status_code, 200)
        self.assertEqual(self.client.get("/stats/overview?start=2026-09-02&end=2026-09-01").status_code, 422)

    def test_flow_totals(self):
        data = self.client.get("/stats/flow?start=2026-09-01&end=2026-09-30").json()
        self.assertEqual(data["periods"][0], {"period": "2026-09-01", "in_qty": 0, "out_qty": 4, "return_qty": 0})
        self.assertEqual([(s["size"], s["out_qty"], s["return_qty"]) for s in data["sizes"]], [("250", 7, 0), ("260", 9, 2), ("M", 1, 0)])
        self.assertEqual([p["out_qty"] for p in data["products"]], [16, 1])
        one = self.client.get(f"/stats/flow?start=2026-09-01&end=2026-09-30&product_id={self.product_id}").json()
        self.assertEqual([(s["size"], s["out_qty"]) for s in one["sizes"]], [("250", 7), ("260", 9)])
        self.assertEqual(sum(p["out_qty"] for p in one["periods"]), 16)
        self.assertEqual([p["product_id"] for p in one["products"]], [self.product_id])
        moves = self.client.get(f"/movements?product_id={self.product_id}").json()
        self.assertEqual((len(moves), {m["product_id"] for m in moves}), (6, {self.product_id}))
        self.assertEqual(len(self.client.get("/movements").json()), 7)
        # 이전 내역 더 보기: 나눠 받아도 빠지거나 겹치는 내역이 없다 (같은 시각 내역 포함).
        every = [m["id"] for m in self.client.get("/movements").json()]
        pages, cursor = [], ""
        while True:
            page = [m["id"] for m in self.client.get(f"/movements?limit=2{cursor}").json()]
            pages += page
            if len(page) < 2:
                break
            cursor = f"&before_id={page[-1]}"
        self.assertEqual(pages, every)
        older = self.client.get(f"/movements?product_id={self.product_id}&limit=2").json()
        rest = self.client.get(f"/movements?product_id={self.product_id}&before_id={older[-1]['id']}").json()
        self.assertEqual([m["id"] for m in older + rest], [m["id"] for m in moves])
        self.assertEqual(self.client.get("/movements?before_id=999999").status_code, 404)
        # 제품명으로 묶어 볼 때는 여러 제품을 함께 요청한다.
        both = "&".join(f"product_id={p['product_id']}" for p in data["products"])
        self.assertEqual(self.client.get(f"/stats/flow?start=2026-09-01&end=2026-09-30&{both}").json(), data)
        self.assertEqual(len(self.client.get(f"/movements?{both}").json()), 7)
        monthly = self.client.get("/stats/flow?start=2026-08-01&unit=monthly").json()["periods"]
        self.assertEqual([(p["period"], p["out_qty"]) for p in monthly], [("2026-08", 50), ("2026-09", 17), ("2026-10", 60)])

    def test_legacy_image_still_readable(self):
        product = self.db.get(Product, self.product_id)
        product.image_data = b"legacy image bytes"
        product.image_mime = "image/png"
        self.db.commit()
        from app.routers.products import get_image
        response = get_image(self.product_id, self.db)
        self.assertEqual(response.body, b"legacy image bytes")

    def test_storage_failure_keeps_existing_image(self):
        product = self.db.get(Product, self.product_id)
        product.image_data = b"legacy image bytes"
        product.image_mime = "image/png"
        self.db.commit()
        with patch("app.storage.enabled", return_value=True), patch("app.storage.upload_image", side_effect=RuntimeError("storage unavailable")):
            response = self.client.post(f"/products/{self.product_id}/image", files={"file": ("test.png", b"new bytes", "image/png")})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(product.image_data, b"legacy image bytes")
        self.assertIsNone(product.image_object_key)


if __name__ == "__main__":
    unittest.main()
