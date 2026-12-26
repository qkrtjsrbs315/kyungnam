"use client";

import { useState } from "react";
import { won } from "@/lib/api";
import { niceScale } from "./MonthlyChart";

export const SALES_COLOR = "#4a3aa7";
const HEIGHT = 170;

/** 그래프 눈금과 좁은 칸에 쓰는 짧은 금액 (1,250,000 → 125만) */
export function shortWon(value: number) {
  const size = Math.abs(value);
  const text = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  if (size >= 1e8) return `${text(value / 1e8)}억`;
  if (size >= 1e4) return `${text(value / 1e4)}만`;
  return value.toLocaleString();
}

/** 기간별 순매출 막대그래프. 반품이 더 많은 날은 0으로 그리고 금액은 그대로 알려준다. */
export default function SalesTrend({ rows, head }: { rows: { label: string; amount: number; qty: number }[]; head: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(0, ...rows.map((r) => r.amount));
  if (max === 0) return <p className="text-sm text-gray-500">이 기간에 단가가 입력된 출고가 없습니다. 출고 등록 때 단가를 넣으면 매출이 표시됩니다.</p>;
  const { yMax, tickVals } = niceScale(max);
  const every = Math.ceil(rows.length / 6);
  return <div>
    <div className="flex pt-2">
      <div className="relative w-12 shrink-0" style={{ height: HEIGHT }}>
        {[0, ...tickVals].map((v) => <span key={v} className="absolute right-2 -translate-y-1/2 whitespace-nowrap text-[11px] tabular-nums text-[#6f6d66]" style={{ top: HEIGHT * (1 - v / yMax) }}>{shortWon(v)}</span>)}
      </div>
      <div className="relative min-w-0 flex-1" style={{ height: HEIGHT }}>
        {tickVals.map((v) => <div key={v} className="absolute inset-x-0 h-px bg-[#e1e0d9]" style={{ top: HEIGHT * (1 - v / yMax) }} />)}
        <div className="absolute inset-x-0 bottom-0 h-px bg-[#c3c2b7]" />
        <div className="absolute inset-0 flex">{rows.map((r, i) => <div key={r.label} role="img" tabIndex={0} aria-label={`${r.label} 매출 ${won(r.amount)}, 출고 ${r.qty}개`}
          onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
          className={`relative flex min-w-0 flex-1 items-end justify-center px-px ${hover === i ? "bg-gray-900/[.04]" : ""}`}>
          <div className="w-full max-w-6 rounded-t-[4px]" style={{ height: r.amount > 0 ? Math.max(2, (r.amount / yMax) * HEIGHT) : 0, background: SALES_COLOR }} />
          {hover === i && <div className={`pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg ${i < rows.length / 2 ? "left-0" : "right-0"}`}>
            <p className="text-gray-500">{r.label}</p><p className="font-extrabold">{won(r.amount)}</p><p className="text-gray-500">출고 {r.qty.toLocaleString()}개</p></div>}
        </div>)}</div>
      </div>
    </div>
    <div className="ml-12 mt-1.5 flex">{rows.map((r, i) => <span key={r.label} className="flex min-w-0 flex-1 justify-center text-[11px] tabular-nums text-[#6f6d66]"><span className="whitespace-nowrap">{i % every === 0 ? r.label : ""}</span></span>)}</div>
    <details className="mt-3"><summary className="cursor-pointer select-none text-xs font-bold text-gray-500">표로 보기</summary>
      <table className="mt-2 w-full text-xs tabular-nums"><thead><tr className="text-right text-gray-500"><th className="py-1.5 text-left">{head}</th><th>출고</th><th>순매출</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.label} className="border-t border-gray-100 text-right"><td className="py-1.5 text-left">{r.label}</td><td>{r.qty.toLocaleString()}개</td><td>{won(r.amount)}</td></tr>)}</tbody></table></details>
  </div>;
}
