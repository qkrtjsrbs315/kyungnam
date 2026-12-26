"use client";

import { byOut, DAYS, daysText, stockRow, urgent, useOutgoing } from "@/lib/stock";
import { Product } from "@/lib/api";

/** 최근 30일에 많이 나간 제품 5개의 남은 재고와 예상 기간 */
export default function FrequentStock({ products, selected, onSelect }: {
  products: Product[]; selected?: number | null; onSelect: (product: Product) => void;
}) {
  const { outgoing, error } = useOutgoing();
  const rows = products.map((p) => stockRow(p, outgoing)).filter((r) => r.out > 0).sort(byOut).slice(0, 5);
  const max = Math.max(1, ...rows.map((r) => r.stock));

  return <section aria-label="자주 나가는 제품 재고" className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4">
    <h2 className="mb-1 text-sm font-extrabold">자주 나가는 제품 재고 <span className="ml-1 text-xs font-normal text-gray-500">최근 {DAYS}일 출고순</span></h2>
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !outgoing ? <p role="status" className="text-sm text-gray-500">불러오는 중…</p>
      : !rows.length ? <p className="text-sm text-gray-500">최근 {DAYS}일 동안 출고된 제품이 없습니다.</p>
      : <ol className="divide-y divide-gray-100" aria-label="자주 나가는 제품 목록">{rows.map((r, i) => <li key={r.product.id}>
        <button type="button" aria-pressed={selected === r.product.id} title={`최근 ${DAYS}일 출고 ${r.out.toLocaleString()}개`} onClick={() => onSelect(r.product)}
          className={`flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-1 py-2 text-left text-sm hover:bg-gray-50 ${selected === r.product.id ? "bg-gray-100" : ""}`}>
          <span className="w-full min-w-0 truncate sm:w-72"><b className="mr-2 tabular-nums text-gray-400">{i + 1}</b><b>{r.name}</b> <span className="text-xs text-gray-500">{r.product.color}</span></span>
          <span className="min-w-0 flex-1"><span className="block h-3 rounded-r-[4px] bg-[#475569]" style={{ width: r.stock ? `${Math.max(1, (r.stock / max) * 100)}%` : 2 }} /></span>
          <b className="w-16 shrink-0 text-right tabular-nums">{r.stock.toLocaleString()}개</b>
          <span className={`w-24 shrink-0 text-right text-xs ${urgent(r) ? "font-bold text-red-700" : "text-gray-500"}`}>{urgent(r) && "⚠ "}{daysText(r)}</span>
        </button></li>)}</ol>}
  </section>;
}
