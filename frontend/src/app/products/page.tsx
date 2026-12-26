"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  WORK_TYPE_LABEL,
} from "@/lib/api";

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Product | null>(null);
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

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return products.filter((p) =>
      `${p.model ?? ""} ${p.name} ${p.color ?? ""} ${p.brand?.name ?? ""} ${p.item_type ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [products, query]);

  const totalOf = (p: Product) => p.variants.reduce((a, v) => a + v.stock, 0);
  const lowCount = (p: Product) => p.variants.filter((v) => v.stock <= p.low_stock_threshold).length;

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

  const input = "w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm bg-white";

  return (
    <div>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold">제품·재고</h1>
          <p className="text-sm text-gray-500 mt-1">여기서 등록·수정한 제품은 홈페이지에도 자동 반영됩니다. 홈페이지 판매가격과 BEST 지정은 홈페이지 상품 관리에서 설정하세요.</p>
        </div>
        <div className="flex flex-wrap gap-2">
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
      <div className="bg-white border border-gray-200 rounded-2xl p-5">
        <input
          className={`${input} mb-3`}
          placeholder="모델명, 제품명, 브랜드, 색상 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="py-2.5 px-2">구분</th>
                <th className="py-2.5 px-2">제품</th>
                <th className="py-2.5 px-2">브랜드</th>
                <th className="py-2.5 px-2">색상</th>
                <th className="py-2.5 px-2">용도</th>
                <th className="py-2.5 px-2 text-right">총재고</th>
                <th className="py-2.5 px-2">부족 사이즈</th>
                <th className="py-2.5 px-2 text-right">관리</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => setSelected(p)}
                  className="border-t border-gray-100 cursor-pointer hover:bg-gray-50"
                >
                  <td className="py-3 px-2">{p.category === "shoe" ? "신발" : "용품"}</td>
                  <td className="py-3 px-2 font-bold">{productLabel(p)}</td>
                  <td className="py-3 px-2">{p.brand?.name ?? "미지정"}</td>
                  <td className="py-3 px-2">{p.color ?? "-"}</td>
                  <td className="py-3 px-2">{p.work_type ? WORK_TYPE_LABEL[p.work_type] : "-"}</td>
                  <td className="py-3 px-2 text-right tabular-nums">{totalOf(p).toLocaleString()}개</td>
                  <td className="py-3 px-2">{lowCount(p)}개</td>
                  <td className="py-1 px-2 text-right">
                    <button type="button" className="min-h-10 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold hover:border-gray-400"
                      onClick={(e) => { e.stopPropagation(); setEditing(p); }}>수정</button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-gray-500">
                    등록된 제품이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="bg-white border border-gray-200 rounded-2xl p-5 mt-4">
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
