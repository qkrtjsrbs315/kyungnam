"use client";

import { byOut, DAYS, daysText, stockRow, urgent, useOutgoing } from "@/lib/stock";
import { Product } from "@/lib/api";
import { SERIES } from "./MonthlyChart";

const OUT_COLOR = SERIES[1].color, STOCK_COLOR = "#475569";

/** 최근 30일에 많이 나간 제품 순으로 남은 재고와 잘 나가는 사이즈를 보여준다. */
export default function FrequentStock({ products, refresh, selected, onSelect }: {
  products: Product[]; refresh?: unknown; selected?: number | null; onSelect: (product: Product) => void;
}) {
  const { outgoing, error } = useOutgoing(refresh);
  const rows = products.map((p) => stockRow(p, outgoing)).filter((r) => r.out > 0).sort(byOut).slice(0, 10);
  const max = Math.max(1, ...rows.flatMap((r) => [r.out, r.stock]));
  const bar = (label: string, value: number, color: string) => <span className="flex items-center gap-2 text-xs">
    <span className="w-6 shrink-0 text-gray-500">{label}</span>
    <span className="min-w-0 flex-1"><span className="block h-2.5 rounded-r-[4px]" style={{ width: value ? `${Math.max(1, (value / max) * 100)}%` : 2, background: color }} /></span>
    <b className="w-14 shrink-0 text-right tabular-nums">{value.toLocaleString()}개</b></span>;

  return <section aria-label="자주 나가는 제품 재고" className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4">
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="text-sm font-extrabold">자주 나가는 제품 재고 <span className="ml-1 text-xs font-normal text-gray-500">최근 {DAYS}일 출고 많은 순 · 이 속도로 나갈 때 남은 기간</span></h2>
      <p className="flex gap-3 text-xs text-gray-600">{([["출고", OUT_COLOR], ["재고", STOCK_COLOR]] as const).map(([label, color]) =>
        <span key={label} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />{label}</span>)}</p>
    </div>
    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !outgoing ? <p role="status" className="text-sm text-gray-500">불러오는 중…</p>
      : !rows.length ? <p className="text-sm text-gray-500">최근 {DAYS}일 동안 출고된 제품이 없습니다.</p>
      : <ol className="grid max-h-[26rem] grid-cols-1 gap-2 overflow-y-auto lg:grid-cols-2" tabIndex={0} aria-label="자주 나가는 제품 목록">{rows.map((r, i) => {
        const popular = [...r.sizes].sort((a, b) => b[1] - a[1]).slice(0, 4);
        return <li key={r.product.id} className="min-w-0"><button type="button" aria-pressed={selected === r.product.id} onClick={() => onSelect(r.product)}
          className={`block w-full rounded-xl border p-3 text-left hover:border-gray-400 ${selected === r.product.id ? "border-gray-900 bg-gray-50" : "border-gray-200"}`}>
          <span className="mb-1.5 flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate"><b className="mr-1.5 tabular-nums text-gray-500">{i + 1}</b><b>{r.name}</b> <span className="text-xs text-gray-500">{r.product.color}</span></span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${urgent(r) ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-700"}`}>{urgent(r) && "⚠ "}{daysText(r)}</span></span>
          {bar("출고", r.out, OUT_COLOR)}{bar("재고", r.stock, STOCK_COLOR)}
          <span className="mt-2 flex flex-wrap items-center gap-1 text-xs"><span className="text-gray-500">잘 나가는 사이즈</span>{popular.map(([size]) => {
            const left = r.product.variants.find((v) => v.size === size)?.stock ?? 0, low = left <= r.product.low_stock_threshold;
            return <span key={size} className={`rounded border px-1.5 py-0.5 tabular-nums ${low ? "border-red-200 bg-red-50 text-red-700" : "border-gray-200"}`}><b>{size}</b> {left ? `${left}개 남음` : "품절"}</span>;
          })}</span>
        </button></li>;
      })}</ol>}
  </section>;
}
