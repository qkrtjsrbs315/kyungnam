"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import FrequentStock from "@/components/FrequentStock";
import StockBoard from "@/components/StockBoard";
import ProductEditor from "@/components/ProductEditor";
import { syncWebsiteProducts } from "@/lib/website";
import {
  api,
  Brand,
  downloadInventoryExcel,
  Product,
  productImageSrc,
  productLabel,
  uploadProductImage,
} from "@/lib/api";

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const detail = useRef<HTMLDivElement>(null);
  function select(p: Product) {
    setSelected(p);
    // 상세는 긴 표 아래에 열리므로 보이는 곳으로 이동한다.
    window.setTimeout(() => detail.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }
  // null: 새 제품 등록, undefined: 닫힘
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);
  const [syncMessage, setSyncMessage] = useState("");
  const [syncing, setSyncing] = useState(false);
  const syncWebsite = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await syncWebsiteProducts();
      setSyncMessage(`홈페이지 반영 완료 · 재고 제품 ${result.total}개 연결`);
    } catch (e) {
      setSyncMessage(`재고 저장은 유지됩니다. 홈페이지 반영을 다시 시도해주세요: ${(e as Error).message}`);
    } finally { setSyncing(false); }
  }, []);
  useEffect(() => { void syncWebsite(); }, [syncWebsite]);

  const load = useCallback(() => {
    api<Product[]>("/products").then(setProducts).catch(() => {});
    api<Brand[]>("/brands").then(setBrands).catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function remove(p: Product) {
    if (!confirm(`'${productLabel(p)}' 제품을 삭제할까요?`)) return;
    await api(`/products/${p.id}`, { method: "DELETE" });
    setSelected(null);
    load();
    await syncWebsite();
  }

  async function changeImage(p: Product, file: File) {
    try {
      const updated = await uploadProductImage(p.id, file);
      setSelected(updated);
      load();
      await syncWebsite();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  function saved(product: Product) {
    setEditing(undefined);
    setSelected(product);
    load();
    void syncWebsite();
  }

  async function exportExcel() {
    try {
      await downloadInventoryExcel();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  return (
    <div>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold">제품·재고</h1>
          <p className="text-sm text-gray-500 mt-1">여기서 등록·수정한 제품은 홈페이지에도 자동 반영됩니다. 홈페이지 판매가격과 BEST 지정은 홈페이지 상품 관리에서 설정하세요.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 text-sm">
          <a href="/website-products" className="rounded-lg border border-gray-200 bg-white font-bold px-4 py-2.5">홈페이지 상품 관리</a>
          <button onClick={exportExcel} className="rounded-lg border border-gray-200 bg-white font-bold px-4 py-2.5">
            📊 엑셀 다운로드
          </button>
          <button onClick={() => setEditing(null)} className="rounded-lg bg-gray-900 text-white font-bold px-4 py-2.5">
            + 제품 등록
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm" role="status">
        <span>{syncing ? "홈페이지 상품 반영 중…" : syncMessage}</span>
        <button disabled={syncing} onClick={() => void syncWebsite()} className="rounded-lg border bg-white px-3 py-2 disabled:opacity-50">홈페이지 다시 반영</button>
      </div>
      <div className="space-y-4">
        <FrequentStock products={products} refresh={products} selected={selected?.id} onSelect={select} />
        <StockBoard products={products} refresh={products} selected={selected?.id} onSelect={select} onEdit={setEditing} />
      </div>

      {selected && (
        <div ref={detail} className="bg-white border border-gray-200 rounded-2xl p-5 mt-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-extrabold text-lg">{productLabel(selected)}</h3>
            <div className="flex gap-2">
              <button
                onClick={() => setEditing(selected)}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-bold"
              >
                제품·사이즈 수정
              </button>
              <button
                onClick={() => remove(selected)}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-bold text-red-600"
              >
                제품 삭제
              </button>
            </div>
          </div>
          <p className="text-sm text-gray-500 mb-1">
            브랜드 {selected.brand?.name ?? "미지정"}{selected.item_type && ` · 품목 ${selected.item_type}`}{" "}
            · 색상 {selected.color ?? "-"} · 부족재고 기준 {selected.low_stock_threshold}개 이하
            {selected.base_price != null && ` · 대리점가 ${selected.base_price.toLocaleString()}원`}
          </p>
          {selected.memo && (
            <p className="text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 mb-3 whitespace-pre-wrap">
              📝 {selected.memo}
            </p>
          )}
          <div className="mb-3" />
          <div className="flex items-end gap-3 mb-4">
            {productImageSrc(selected) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={productImageSrc(selected)!}
                alt={selected.name}
                className="max-h-40 rounded-xl border border-gray-200"
              />
            )}
            <label className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold cursor-pointer hover:bg-gray-50">
              {productImageSrc(selected) ? "이미지 변경" : "이미지 업로드"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) changeImage(selected, f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[640px] w-full text-sm text-center">
              <thead>
                <tr className="text-xs text-gray-500">
                  {selected.variants.map((v) => (
                    <th key={v.id} className="py-2 px-1">{v.size}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {selected.variants.map((v) => (
                    <td key={v.id} className="py-1 px-1">
                      <span
                        className={`inline-flex px-2 py-1 rounded-full text-xs font-bold ${
                          v.stock <= selected.low_stock_threshold
                            ? "bg-red-50 text-red-600"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {v.stock}
                      </span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing !== undefined && (
        <ProductEditor key={editing?.id ?? "new"} product={editing} products={products} brands={brands}
          onBrandAdded={(b) => setBrands((prev) => [...prev, b])} onClose={() => setEditing(undefined)} onSaved={saved} />
      )}
    </div>
  );
}
