"use client";

import { Dispatch, SetStateAction, useEffect, useState } from "react";
import { api, Flow, FlowTotals, GOODS_SIZES, kstDate, Movement, Product, productLabel } from "@/lib/api";
import { BarList } from "./Bars";
import { ChipGroup } from "./Controls";
import { FlowChart, SERIES } from "./MonthlyChart";

/** 제품명이 같은 여러 모델을 한 번에 고른 것 */
export type NameGroup = { name: string; ids: number[] };
/** 선택한 상품 id, 제품명 묶음, 전체 합계("all"), 아직 정하지 않음(null: 거래가 가장 많은 상품을 자동 선택) */
export type FlowSelection = number | NameGroup | "all" | null;
export const productQuery = (selected: FlowSelection) =>
  (typeof selected === "number" ? [selected] : selected && selected !== "all" ? selected.ids : []).map((id) => `&product_id=${id}`).join("");

const RANGES = [["7", "7일"], ["30", "30일"], ["12m", "12개월"]] as const;
const KEY = { in: "in_qty", out: "out_qty", return: "return_qty" } as const;
const ZERO: FlowTotals = { in_qty: 0, out_qty: 0, return_qty: 0 };
const sizeOrder = (size: string) => (GOODS_SIZES.includes(size) ? GOODS_SIZES.indexOf(size) : Number(size) || 9999);
const korean = (a: string, b: string) => a.localeCompare(b, "ko", { numeric: true });
const brandOf = (p: Product) => p.brand?.name ?? "미지정";
const moved = (t: FlowTotals) => t.in_qty + t.out_qty + t.return_qty;

function periods(range: string): string[] {
  if (range === "12m") {
    const [year, month] = kstDate().split("-").map(Number);
    return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 7));
  }
  const days = Number(range);
  return Array.from({ length: days }, (_, i) => kstDate(new Date(Date.now() - (days - 1 - i) * 86400000)));
}
const flowUrl = (range: string) =>
  range === "12m" ? `/stats/flow?unit=monthly&start=${periods(range)[0]}-01` : `/stats/flow?unit=daily&start=${periods(range)[0]}`;

/** 상품을 카테고리처럼 골라 사이즈별 입고·출고·반품과 현재 재고를 본다. refresh 값이 바뀌면 다시 불러온다. */
export default function FlowPanel({ type = "all", refresh, selected, onSelect }: {
  type?: "all" | Movement["type"]; refresh?: unknown;
  selected: FlowSelection; onSelect: Dispatch<SetStateAction<FlowSelection>>;
}) {
  const [range, setRange] = useState("30");
  const [picked, setPicked] = useState<Movement["type"]>("out");
  const [base, setBase] = useState<{ range: string; flow: Flow; products: Product[] } | null>(null);
  const [detail, setDetail] = useState<{ query: string; range: string; flow: Flow } | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [brand, setBrand] = useState("");
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false); // 좁은 화면의 상품 목록

  const wanted = productQuery(selected);
  useEffect(() => {
    let cancelled = false;
    Promise.all([api<Flow>(flowUrl(range)), api<Product[]>("/products")])
      .then(([flow, products]) => {
        if (cancelled) return;
        setBase({ range, flow, products }); setError("");
        const top = [...flow.products].sort((a, b) => moved(b) - moved(a))[0];
        onSelect((s) => s ?? top?.product_id ?? products[0]?.id ?? "all");
      })
      .catch((e: Error) => { if (!cancelled) { setError(e.message); onSelect((s) => s ?? "all"); } });
    return () => { cancelled = true; };
  }, [range, refresh, onSelect]);

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    api<Flow>(`${flowUrl(range)}${wanted}`)
      .then((flow) => { if (!cancelled) { setDetail({ query: wanted, range, flow }); setError(""); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [wanted, range, refresh]);

  const totals = new Map(base?.flow.products.map((p) => [p.product_id, p]));
  const product = base?.products.find((p) => p.id === selected);
  const group = selected && typeof selected === "object" ? selected : null;
  const members = product ? [product] : group ? (base?.products ?? []).filter((p) => group.ids.includes(p.id)) : [];
  const title = product ? productLabel(product) : group ? `${group.name} (${members.length}개 상품 합계)` : "전체 상품 합계";
  const brands = [...new Set(base?.products.map(brandOf))].sort(korean);
  const inBrand = (base?.products ?? []).filter((p) => !brand || brandOf(p) === brand);
  const names = [...new Set(inBrand.map((p) => p.name))].sort(korean);
  const sameName = inBrand.filter((p) => p.name === name);
  const needle = query.trim().toLowerCase();
  const listed = (name ? sameName : inBrand)
    .filter((p) => `${p.model ?? ""} ${p.name} ${p.color ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => moved(totals.get(b.id) ?? ZERO) - moved(totals.get(a.id) ?? ZERO) || korean(productLabel(a), productLabel(b)));

  const shown = members.length ? (detail?.query === wanted ? detail : null) : base;
  const byPeriod = new Map(shown?.flow.periods.map((p) => [p.period, p]));
  const periodRows = periods(shown?.range ?? range).map((period) => ({
    ...(byPeriod.get(period) ?? ZERO),
    label: period.length === 7 ? period.slice(2).replace("-", ".") : `${Number(period.slice(5, 7))}/${Number(period.slice(8))}`,
  }));
  const bySize = new Map(shown?.flow.sizes.map((s) => [s.size, s]));
  const stock = new Map<string, number>();
  for (const v of members.flatMap((p) => p.variants)) stock.set(v.size, (stock.get(v.size) ?? 0) + v.stock);
  const sizeRows = [...stock].sort(([a], [b]) => sizeOrder(a) - sizeOrder(b)).map(([size, count]) => ({ ...(bySize.get(size) ?? ZERO), label: size, stock: count }));
  const sum = (key: keyof FlowTotals) => (shown?.flow.periods ?? []).reduce((n, p) => n + p[key], 0);
  const only = type === "all" ? undefined : KEY[type];
  const kind = type === "all" ? picked : type;
  const series = SERIES.find((s) => s.key === KEY[kind])!;
  const rangeLabel = RANGES.find(([v]) => v === (shown?.range ?? range))![1];

  function choose(id: FlowSelection) { onSelect(id); setOpen(false); }
  function chooseBrand(next: string) { setBrand(next); setName(""); }
  /** 제품명을 고르면 바로 그 제품명의 합계를 보여주고, 상품이 하나뿐이면 그 상품을 연다. */
  function chooseName(next: string) {
    setName(next);
    const ids = inBrand.filter((p) => p.name === next).map((p) => p.id);
    if (ids.length === 1) choose(ids[0]);
    else if (ids.length) onSelect({ name: next, ids });
  }
  const item = (active: boolean) => `flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm ${active ? "bg-gray-900 text-white" : "hover:bg-gray-100"}`;

  return <section aria-label="상품별 입출고" className="rounded-2xl border border-gray-200 bg-white p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-extrabold">상품별 입출고</h2>
      <ChipGroup label="그래프 기간" options={RANGES} value={range} onChange={setRange} />
    </div>
    {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
    {!base ? !error && <p role="status" className="text-sm text-gray-500">불러오는 중…</p> : <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
      <div className="min-w-0">
        <button type="button" aria-expanded={open} aria-controls="flow-products" onClick={() => setOpen(!open)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-gray-300 px-3 text-left text-sm font-bold lg:hidden">
          <span className="truncate">{title}</span><span className="shrink-0 text-xs text-gray-500">{open ? "닫기 ▲" : "상품 바꾸기 ▼"}</span></button>
        <div id="flow-products" className={`${open ? "block" : "hidden"} mt-2 space-y-2 lg:mt-0 lg:block`}>
          <input type="search" aria-label="상품 검색" placeholder="상품 검색" className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm" value={query} onChange={(e) => setQuery(e.target.value)} />
          {brands.length > 1 && <ChipGroup label="브랜드" options={[["", "전체"], ...brands.map((b) => [b, b] as const)]} value={brand} onChange={chooseBrand} />}
          {names.length > 0 && <div><p className="mb-1 text-xs font-bold text-gray-500">제품명</p>
            <div className="max-h-52 overflow-y-auto"><ChipGroup label="제품명" options={[["", "전체"], ...names.map((n) => [n, n] as const)]} value={name} onChange={chooseName} /></div></div>}
          <ul aria-label="상품 목록" className="max-h-80 space-y-0.5 overflow-y-auto lg:max-h-[34rem]">
            <li><button type="button" aria-pressed={!members.length} className={item(!members.length)} onClick={() => { setName(""); choose("all"); }}><b>전체 상품 합계</b></button></li>
            {sameName.length > 1 && <li><button type="button" aria-pressed={!!group} className={item(!!group)} onClick={() => { choose({ name, ids: sameName.map((p) => p.id) }); }}><b className="truncate">{name} 합계</b></button></li>}
            {listed.map((p) => {
              const t = totals.get(p.id);
              return <li key={p.id}><button type="button" aria-pressed={p.id === selected} className={item(p.id === selected)} onClick={() => choose(p.id)}>
                <span className="min-w-0"><b className="block truncate">{productLabel(p)}</b><span className="block truncate text-xs opacity-70">{[p.brand?.name, p.color].filter(Boolean).join(" · ") || "-"}</span></span>
                <span className="shrink-0 text-right text-xs tabular-nums opacity-80">{t ? <>입고 {t.in_qty.toLocaleString()}<br />출고 {t.out_qty.toLocaleString()}</> : "내역 없음"}</span>
              </button></li>;
            })}
            {!listed.length && <li className="px-3 py-2 text-sm text-gray-500">검색 결과가 없습니다.</li>}
          </ul>
        </div>
      </div>

      <div className="min-w-0">
        <h3 className="text-lg font-extrabold">{title}</h3>
        {!shown ? <p role="status" className="mt-2 text-sm text-gray-500">불러오는 중…</p> : <div className={shown.range !== range ? "opacity-50" : ""}>
          <p className="mb-4 mt-1 text-sm text-gray-600">{rangeLabel} 입고 <b>{sum("in_qty").toLocaleString()}개</b> · 출고 <b>{sum("out_qty").toLocaleString()}개</b> · 반품 <b>{sum("return_qty").toLocaleString()}개</b>
            {members.length > 0 && <> · 현재 재고 <b>{sizeRows.reduce((n, r) => n + r.stock, 0).toLocaleString()}개</b></>}</p>
          {members.length > 0 && <>
            <h4 className="mb-2 text-sm font-bold">사이즈별 입출고</h4>
            <FlowChart sizes rows={sizeRows} head="사이즈" only={only} empty={`최근 ${rangeLabel} 동안 내역이 없습니다.`} />
            <div className="mt-3 overflow-x-auto"><table aria-label="사이즈별 입출고 수량" className="w-full whitespace-nowrap text-sm tabular-nums">
              <thead><tr className="text-right text-xs text-gray-500"><th className="px-2 py-2 text-left">사이즈</th><th className="px-2">입고</th><th className="px-2">출고</th><th className="px-2">반품</th><th className="px-2">현재 재고</th></tr></thead>
              <tbody>{sizeRows.map((r) => <tr key={r.label} className="border-t border-gray-100 text-right">
                <th scope="row" className="px-2 py-2 text-left">{r.label}</th>
                {SERIES.map((s) => <td key={s.key} className={`px-2 ${r[s.key] ? "" : "text-gray-400"}`}>{r[s.key].toLocaleString()}</td>)}
                <td className="px-2 font-bold">{r.stock.toLocaleString()}{product && r.stock <= product.low_stock_threshold && <span className="ml-1 text-xs text-red-600">⚠ 부족</span>}</td></tr>)}</tbody>
            </table></div>
          </>}
          {!product && <div className={group ? "mt-7" : ""}>
            {type === "all" && <div className="mb-3"><ChipGroup label="상품 그래프 구분" options={[["in", "입고"], ["out", "출고"], ["return", "반품"]]} value={picked} onChange={(v) => setPicked(v as Movement["type"])} /></div>}
            <h4 className="mb-2 text-sm font-bold">상품별 {series.label} 수량 <span className="text-xs font-normal text-gray-500">— 누르면 그 상품의 사이즈별로 봅니다</span></h4>
            <BarList label={`상품별 ${series.label} 수량`} color={series.color} onSelect={choose}
              items={shown.flow.products.map((p) => ({ id: p.product_id, name: productLabel({ model: p.product_model, name: p.product_name }), note: p.color ?? undefined, value: p[series.key] }))} />
          </div>}
          <h4 className="mb-2 mt-7 text-sm font-bold">{shown.range === "12m" ? "월별" : "날짜별"} 입출고</h4>
          <FlowChart rows={periodRows} head={shown.range === "12m" ? "월" : "날짜"} only={only} empty="이 기간의 내역이 없습니다." />
        </div>}
      </div>
    </div>}
  </section>;
}
