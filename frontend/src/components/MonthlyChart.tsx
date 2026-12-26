"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FlowTotals, MonthlyRow } from "@/lib/api";

// 검증된 카테고리 팔레트 (dataviz: 슬롯 1~3, 흰 배경 기준 CVD·대비 검증 통과)
export const SERIES = [
  { key: "in_qty", label: "입고", color: "#2a78d6" },
  { key: "out_qty", label: "출고", color: "#eb6834" },
  { key: "return_qty", label: "반품", color: "#1baf7a" },
] as const;

const CHART_HEIGHT = 220;

/** y축 스케일: 1/2/5 × 10^n 단위의 깔끔한 눈금 값들과 상한 */
export function niceScale(max: number): { yMax: number; tickVals: number[] } {
  const rough = Math.max(max, 1) / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(rough, 1))));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
  const yMax = Math.ceil(max / step) * step;
  const tickVals: number[] = [];
  for (let v = step; v <= yMax; v += step) tickVals.push(v);
  return { yMax, tickVals };
}

/** 최근 N개월 'YYYY-MM' 목록 */
function lastMonths(n: number): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

const fmtMonth = (m: string) => `${m.slice(2, 4)}.${m.slice(5, 7)}`;

export default function MonthlyChart({ rows }: { rows: MonthlyRow[] }) {
  const months = useMemo(() => {
    const byMonth = new Map(rows.map((r) => [r.month, r]));
    return lastMonths(12).map((month) => ({
      in_qty: 0, out_qty: 0, return_qty: 0, ...byMonth.get(month), label: fmtMonth(month),
    }));
  }, [rows]);
  return <FlowChart rows={months} head="월" empty="최근 12개월 입출고 내역이 없습니다." />;
}

/** 기간별 입고·출고·반품 막대그래프. only 를 주면 해당 구분만 표시한다. */
export function FlowChart({ rows, head, empty, only, sizes = false, compact = false }: {
  rows: (FlowTotals & { label: string })[]; head: string; empty: string; only?: keyof FlowTotals;
  /** 사이즈별 그래프: 모든 항목의 이름을 표시하고 표는 바깥에서 따로 보여준다. */
  sizes?: boolean;
  /** 대시보드 카드용: 낮고 촘촘하게 그린다. */
  compact?: boolean;
}) {
  const height = compact ? 170 : CHART_HEIGHT;
  const [hover, setHover] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // 좁은 화면에서 가로로 넘칠 때는 가장 최근 기간부터 보여준다.
  useEffect(() => { scroller.current?.scrollTo({ left: sizes ? 0 : scroller.current.scrollWidth }); }, [rows.length, sizes]);
  const series = SERIES.filter((s) => !only || s.key === only);
  const labelEvery = sizes ? 1 : Math.ceil(rows.length / (compact ? 10 : 12));
  const maxVal = Math.max(0, ...rows.flatMap((m) => series.map((s) => m[s.key])));
  const { yMax, tickVals } = niceScale(maxVal);

  if (maxVal === 0) {
    return <p className="text-sm text-gray-500">{empty}</p>;
  }

  return (
    <div>
      {/* 범례 */}
      <div className="flex gap-4 mb-3">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-xs text-gray-600">
            <span className="inline-block w-2.5 h-2.5 rounded-[2px]" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>

      <div ref={scroller} className="overflow-x-auto pt-2"><div style={{ minWidth: sizes ? rows.length * 30 + 48 : rows.length > 12 ? rows.length * (compact ? 12 : 20) + 48 : undefined }}>
      <div className="flex">
        {/* y축 눈금 */}
        <div className="sticky left-0 z-[1] w-12 shrink-0 bg-white pr-2 text-right" style={{ height }}>
          {tickVals.map((v) => (
            <span
              key={v}
              className="absolute right-2 -translate-y-1/2 text-[11px] text-[#898781] tabular-nums"
              style={{ top: height * (1 - v / yMax) }}
            >
              {v.toLocaleString()}
            </span>
          ))}
          <span className="absolute right-2 bottom-0 translate-y-1/2 text-[11px] text-[#898781] tabular-nums">
            0
          </span>
        </div>

        {/* 차트 영역 */}
        <div className="relative flex-1" style={{ height }}>
          {/* 그리드라인 (헤어라인) */}
          {tickVals.map((v) => (
            <div
              key={v}
              className="absolute inset-x-0 h-px bg-[#e1e0d9]"
              style={{ top: height * (1 - v / yMax) }}
            />
          ))}
          {/* 베이스라인 */}
          <div className="absolute inset-x-0 bottom-0 h-px bg-[#c3c2b7]" />

          {/* 기간별 그룹 */}
          <div className="absolute inset-0 flex">
            {rows.map((m, i) => (
              <div
                key={m.label}
                className={`relative flex-1 flex items-end justify-center gap-[2px] ${
                  hover === i ? "bg-gray-900/[.04]" : ""
                }`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={`${m.label} ${series.map((s) => `${s.label} ${m[s.key]}개`).join(", ")}`}
                role="img"
              >
                {series.map((s) => {
                  const v = m[s.key];
                  const h = Math.round((v / yMax) * height);
                  return (
                    <div
                      key={s.key}
                      className="w-full max-w-[24px] rounded-t-[4px]"
                      style={{ height: Math.max(v > 0 ? 2 : 0, h), background: s.color }}
                    />
                  );
                })}

                {/* 툴팁: 해당 기간의 전 시리즈 값 */}
                {hover === i && (
                  <div
                    className={`absolute top-0 z-10 bg-white border border-gray-200 rounded-lg shadow-lg px-3 py-2 whitespace-nowrap ${
                      i < 2 ? "left-0" : i > rows.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                    }`}
                  >
                    <div className="text-[11px] text-gray-500 mb-1">{m.label}</div>
                    {series.map((s) => (
                      <div key={s.key} className="flex items-center gap-2 text-xs py-0.5">
                        <span className="inline-block w-3 h-[3px] rounded-full" style={{ background: s.color }} />
                        <span className="text-gray-500">{s.label}</span>
                        <span className="ml-auto pl-3 font-extrabold text-gray-900 tabular-nums">
                          {m[s.key].toLocaleString()}개
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* x축 라벨 */}
      <div className="flex ml-12 mt-1.5">
        {rows.map((m, i) => (
          <span key={m.label} className="flex min-w-0 flex-1 justify-center text-[11px] text-[#898781] tabular-nums">
            <span className="whitespace-nowrap">{i % labelEvery === 0 ? m.label : ""}</span>
          </span>
        ))}
      </div>

      </div></div>

      {/* 표 뷰 (접근성: 색 대비 보완) */}
      {!sizes && <details className="mt-4">
        <summary className="text-xs font-bold text-gray-500 cursor-pointer select-none">표로 보기</summary>
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-xs min-w-[480px]">
            <thead>
              <tr className="text-left text-gray-500">
                <th className="py-1.5 px-2">{head}</th>
                {series.map((s) => (
                  <th key={s.key} className="py-1.5 px-2 text-right">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.label} className="border-t border-gray-100">
                  <td className="py-1.5 px-2 tabular-nums">{m.label}</td>
                  {series.map((s) => (
                    <td key={s.key} className="py-1.5 px-2 text-right tabular-nums">
                      {m[s.key].toLocaleString()}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>}
    </div>
  );
}
