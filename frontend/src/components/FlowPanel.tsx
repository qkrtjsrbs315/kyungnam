"use client";

import { useEffect, useState } from "react";
import { api, Flow, FlowTotals, kstDate, Movement, productLabel } from "@/lib/api";
import { BarList, SizeColumns } from "./Bars";
import { ChipGroup } from "./Controls";
import { FlowChart, SERIES } from "./MonthlyChart";

const RANGES = [["7", "7일"], ["30", "30일"], ["12m", "12개월"]] as const;
const KEY = { in: "in_qty", out: "out_qty", return: "return_qty" } as const;

function periods(range: string): string[] {
  if (range === "12m") {
    const [year, month] = kstDate().split("-").map(Number);
    return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 7));
  }
  const days = Number(range);
  return Array.from({ length: days }, (_, i) => kstDate(new Date(Date.now() - (days - 1 - i) * 86400000)));
}

/** 입출고 추이와 제품별·사이즈별 수량 그래프. refresh 값이 바뀌면 다시 불러온다. */
export default function FlowPanel({ type = "all", refresh }: { type?: "all" | Movement["type"]; refresh?: unknown }) {
  const [range, setRange] = useState("30");
  const [picked, setPicked] = useState<Movement["type"]>("out");
  const [result, setResult] = useState<{ range: string; flow: Flow } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const monthly = range === "12m";
    const start = periods(range)[0] + (monthly ? "-01" : "");
    api<Flow>(`/stats/flow?start=${start}&unit=${monthly ? "monthly" : "daily"}`)
      .then((flow) => { if (!cancelled) { setResult({ range, flow }); setError(""); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [range, refresh]);

  const kind = type === "all" ? picked : type;
  const series = SERIES.find((s) => s.key === KEY[kind])!;
  const flow = result?.flow;
  const byPeriod = new Map(flow?.periods.map((p) => [p.period, p]));
  const rows = periods(result?.range ?? range).map((period) => {
    const p: FlowTotals = byPeriod.get(period) ?? { in_qty: 0, out_qty: 0, return_qty: 0 };
    return { in_qty: p.in_qty, out_qty: p.out_qty, return_qty: p.return_qty, label: period.length === 7 ? period.slice(2).replace("-", ".") : `${Number(period.slice(5, 7))}/${Number(period.slice(8))}` };
  });
  const sizes = flow?.sizes.filter((s) => s[series.key] > 0) ?? [];

  return <section aria-label="입출고 그래프" className="rounded-2xl border border-gray-200 bg-white p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-extrabold">입출고 그래프</h2>
      <ChipGroup label="그래프 기간" options={RANGES} value={range} onChange={setRange} />
    </div>
    {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
    {!flow ? !error && <p role="status" className="text-sm text-gray-500">불러오는 중…</p> : <div className={result.range !== range ? "opacity-50" : ""}>
      <FlowChart rows={rows} head={result.range === "12m" ? "월" : "날짜"} only={type === "all" ? undefined : KEY[type]} empty="이 기간의 내역이 없습니다." />
      {flow.periods.length > 0 && <div className="mt-6 border-t border-gray-100 pt-5">
        {type === "all" && <div className="mb-4"><ChipGroup label="제품·사이즈 그래프 구분" options={[["in", "입고"], ["out", "출고"], ["return", "반품"]]} value={picked} onChange={(v) => setPicked(v as Movement["type"])} /></div>}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="min-w-0"><h3 className="mb-2 text-sm font-bold">제품별 {series.label} 수량</h3>
            <BarList label={`제품별 ${series.label} 수량`} color={series.color} items={flow.products.map((p) => ({ id: p.product_id, name: productLabel({ model: p.product_model, name: p.product_name }), note: p.color ?? undefined, value: p[series.key] }))} /></div>
          <div className="min-w-0"><h3 className="mb-2 text-sm font-bold">사이즈별 {series.label} 수량</h3>
            {sizes.length ? <SizeColumns label={`사이즈별 ${series.label} 수량`} color={series.color} items={sizes.map((s) => ({ id: s.size, size: s.size, value: s[series.key] }))} /> : <p className="text-sm text-gray-500">표시할 내역이 없습니다.</p>}</div>
        </div>
      </div>}
    </div>}
  </section>;
}
