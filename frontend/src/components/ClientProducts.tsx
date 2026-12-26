"use client";

import { useEffect, useState } from "react";
import { api, ClientProductRow, GOODS_SIZES, kstDate, productLabel } from "@/lib/api";
import { BarList, SizeColumns } from "./Bars";
import { ChipGroup } from "./Controls";
import { SERIES } from "./MonthlyChart";

const RANGES = [["1", "1개월"], ["3", "3개월"], ["12", "1년"], ["all", "전체"]] as const;
const SIZE_ORDER = (size: string) => (GOODS_SIZES.includes(size) ? GOODS_SIZES.indexOf(size) : Number(size) || 9999);

function rangeStart(range: string) {
  if (range === "all") return "";
  const d = new Date();
  const day = d.getDate();
  d.setMonth(d.getMonth() - Number(range));
  if (d.getDate() !== day) d.setDate(0); // 3/31 의 한 달 전은 2월 말일
  return kstDate(d);
}

/** 거래처가 가져간 제품별·사이즈별 수량 */
export default function ClientProducts({ clientId }: { clientId: number }) {
  const [start, setStart] = useState(() => rangeStart("12"));
  const [end, setEnd] = useState("");
  const [view, setView] = useState("graph");
  const [metric, setMetric] = useState<"out_qty" | "return_qty">("out_qty");
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<{ key: string; rows: ClientProductRow[]; error: string } | null>(null);
  const query = new URLSearchParams({ ...(start && { start }), ...(end && { end }) }).toString();
  const key = `/stats/clients/${clientId}/products?${query}`;

  useEffect(() => {
    let cancelled = false;
    api<ClientProductRow[]>(key)
      .then((rows) => { if (!cancelled) setResult({ key, rows, error: "" }); })
      .catch((e: Error) => { if (!cancelled) setResult({ key, rows: [], error: e.message }); });
    return () => { cancelled = true; };
  }, [key]);

  const loading = result?.key !== key;
  const rows = loading ? [] : result.rows;
  const products = [...new Set(rows.map((r) => r.product_id))]
    .map((id) => rows.filter((r) => r.product_id === id))
    .map((sizes) => ({
      ...sizes[0],
      sizes: [...sizes].sort((a, b) => SIZE_ORDER(a.size) - SIZE_ORDER(b.size)),
      out: sizes.reduce((n, r) => n + r.out_qty, 0),
      returned: sizes.reduce((n, r) => n + r.return_qty, 0),
    }))
    .sort((a, b) => b.out - a.out);
  const out = products.reduce((n, p) => n + p.out, 0);
  const returned = products.reduce((n, p) => n + p.returned, 0);
  const shownMetric = returned > 0 ? metric : "out_qty";
  const series = SERIES.find((s) => s.key === shownMetric)!;
  const focus = products.find((p) => p.product_id === picked);
  const bySize = new Map<string, number>();
  for (const r of focus ? focus.sizes : rows) bySize.set(r.size, (bySize.get(r.size) ?? 0) + r[shownMetric]);
  const sizeItems = [...bySize].filter(([, value]) => value > 0).sort((a, b) => SIZE_ORDER(a[0]) - SIZE_ORDER(b[0]))
    .map(([size, value]) => ({ id: size, size, value }));
  const dateInput = "rounded-lg border border-gray-200 px-2 py-1.5 text-xs bg-white";

  return (
    <section aria-label="제품별 출고 수량">
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {RANGES.map(([value, label]) => {
          const active = !end && start === rangeStart(value);
          return (
            <button key={value} type="button" aria-pressed={active} onClick={() => { setStart(rangeStart(value)); setEnd(""); }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${active ? "bg-gray-900 text-white border-gray-900" : "border-gray-200"}`}>
              {label}
            </button>
          );
        })}
        <input type="date" aria-label="조회 시작일" className={dateInput} value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} />
        <span className="text-xs text-gray-500">~</span>
        <input type="date" aria-label="조회 종료일" className={dateInput} value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
      </div>
      {loading ? (
        <p role="status" className="text-sm text-gray-500">불러오는 중…</p>
      ) : result.error ? (
        <p role="alert" className="text-sm text-red-700">{result.error}</p>
      ) : products.length === 0 ? (
        <p className="text-sm text-gray-500">이 기간에 가져간 제품이 없습니다. 출고 등록 시 거래처를 선택한 건만 표시됩니다.</p>
      ) : (
        <>
          <p className="text-sm mb-2">
            제품 {products.length}종 · 출고 <b>{out.toLocaleString()}개</b>
            {returned > 0 && <> · 반품 {returned.toLocaleString()}개 · 반품 제외 <b>{(out - returned).toLocaleString()}개</b></>}
          </p>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <ChipGroup label="보기 방식" options={[["graph", "그래프"], ["list", "목록"]]} value={view} onChange={setView} />
            {view === "graph" && returned > 0 && <ChipGroup label="그래프 구분" options={[["out_qty", "출고"], ["return_qty", "반품"]]} value={metric} onChange={(v) => setMetric(v as typeof metric)} />}
          </div>
          {view === "graph" ? <div className="space-y-5">
            <div><h5 className="mb-1 text-xs font-bold text-gray-600">제품별 {series.label} 수량 <span className="font-normal">— 누르면 그 제품의 사이즈만 봅니다</span></h5>
              <BarList label={`제품별 ${series.label} 수량`} color={series.color} selected={focus?.product_id} onSelect={(id) => setPicked(id === picked ? null : id)}
                items={products.map((p) => ({ id: p.product_id, name: productLabel({ model: p.product_model, name: p.product_name }), note: p.color ?? undefined, value: shownMetric === "out_qty" ? p.out : p.returned }))} /></div>
            <div><h5 className="mb-1 text-xs font-bold text-gray-600">사이즈별 {series.label} 수량 <span className="font-normal">— {focus ? productLabel({ model: focus.product_model, name: focus.product_name }) : "전체 제품"}</span>
              {focus && <button type="button" className="ml-2 underline" onClick={() => setPicked(null)}>전체 보기</button>}</h5>
              {sizeItems.length ? <SizeColumns label={`사이즈별 ${series.label} 수량`} color={series.color} items={sizeItems} /> : <p className="text-sm text-gray-500">표시할 내역이 없습니다.</p>}</div>
          </div> : <ul className="divide-y divide-gray-100 border-y border-gray-100">
            {products.map((p) => (
              <li key={p.product_id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm">{productLabel({ model: p.product_model, name: p.product_name })}</p>
                    <p className="text-xs text-gray-500">{[p.brand_name, p.color].filter(Boolean).join(" · ") || "-"}</p>
                  </div>
                  <p className="text-sm font-bold tabular-nums shrink-0 text-right">
                    {p.out.toLocaleString()}개
                    {p.returned > 0 && <span className="block text-xs font-normal text-red-600">반품 {p.returned.toLocaleString()}개</span>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {p.sizes.map((s) => (
                    <span key={s.size} className="rounded-lg bg-gray-50 border border-gray-200 px-2.5 py-1 text-xs tabular-nums">
                      {s.size} <b>{s.out_qty.toLocaleString()}개</b>
                      {s.return_qty > 0 && <span className="text-red-600"> (반품 {s.return_qty.toLocaleString()})</span>}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>}
        </>
      )}
    </section>
  );
}
