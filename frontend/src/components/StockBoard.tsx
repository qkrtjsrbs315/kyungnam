"use client";

import { useState } from "react";
import { Product, WORK_TYPE_LABEL } from "@/lib/api";
import { brandOf, byName, byOut, DAYS, daysText, sizeOrder, StockRow, stockRow, urgent, useOutgoing } from "@/lib/stock";
import { SizeColumns } from "./Bars";
import { ChipGroup, Switch } from "./Controls";

type Props = { rows: StockRow[]; selected?: number; onSelect: (p: Product) => void; onEdit: (p: Product) => void };
const editButton = (p: Product, onEdit: Props["onEdit"]) => <button type="button" aria-label={`${p.model ?? p.name} 수정`} className="min-h-9 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold hover:border-gray-400"
  onClick={(e) => { e.stopPropagation(); onEdit(p); }}>수정</button>;

/** 제품 × 사이즈 표. 칸의 숫자가 남은 재고다. */
function Matrix({ title, rows, selected, onSelect, onEdit }: Props & { title: string }) {
  const sizes = [...new Set(rows.flatMap((r) => r.product.variants.map((v) => v.size)))].sort((a, b) => sizeOrder(a) - sizeOrder(b));
  const totals = sizes.map((s) => rows.reduce((n, r) => n + (r.product.variants.find((v) => v.size === s)?.stock ?? 0), 0));
  const sticky = "sticky left-0 z-[1] bg-white";
  return <div>
    <h3 className="mb-1.5 text-sm font-bold">{title} <span className="text-xs font-normal text-gray-500">{rows.length}종 · 남은 재고 {rows.reduce((n, r) => n + r.stock, 0).toLocaleString()}개</span></h3>
    <div role="region" aria-label={`${title} 사이즈별 재고`} tabIndex={0} className="max-h-[70dvh] overflow-auto rounded-xl border border-gray-200">
      <table className="w-full border-separate border-spacing-0 whitespace-nowrap text-center text-xs tabular-nums">
        <thead className="sticky top-0 z-[2] bg-gray-50 text-gray-600"><tr>
          <th className="sticky left-0 z-[1] border-b border-gray-200 bg-gray-50 px-3 py-2 text-left">제품</th><th className="border-b border-gray-200 px-2">합계</th>
          {sizes.map((s) => <th key={s} className="border-b border-gray-200 px-1">{s}</th>)}
          <th className="border-b border-gray-200 px-2">{DAYS}일 출고</th><th className="border-b border-gray-200 px-2">남은 기간</th><th className="border-b border-gray-200"><span className="sr-only">관리</span></th></tr></thead>
        <tbody>{rows.map((r) => { const p = r.product, active = p.id === selected, line = "border-b border-gray-100";
          return <tr key={p.id} onClick={() => onSelect(p)} className={`cursor-pointer ${active ? "bg-gray-100" : "hover:bg-gray-50"}`}>
            <th scope="row" className={`${line} ${active ? "sticky left-0 z-[1] bg-gray-100" : sticky} max-w-36 px-3 py-2 text-left sm:max-w-56`}>
              <button type="button" title={r.name} className="block max-w-full truncate text-left underline-offset-4 hover:underline">{r.name}</button>
              <span className="block truncate font-normal text-gray-500">{[p.brand?.name, p.color, p.work_type ? WORK_TYPE_LABEL[p.work_type] : p.item_type].filter(Boolean).join(" · ") || "-"}</span></th>
            <td className={`${line} px-2 text-sm font-extrabold`}>{r.stock.toLocaleString()}</td>
            {sizes.map((s) => { const v = p.variants.find((x) => x.size === s);
              if (!v) return <td key={s} className={`${line} text-gray-300`} aria-label="취급 안 함">·</td>;
              const low = v.stock <= p.low_stock_threshold;
              return <td key={s} className={`${line} px-0.5`} title={`${r.name} ${s} · 남은 재고 ${v.stock}개 · ${DAYS}일 출고 ${r.sizes.get(s) ?? 0}개`}>
                <span className={`inline-block min-w-8 rounded px-1 py-1 ${v.stock === 0 ? "bg-red-600 font-bold text-white" : low ? "bg-red-50 font-bold text-red-700" : ""}`}>{v.stock.toLocaleString()}</span></td>; })}
            <td className={`${line} px-2`}>{r.out ? r.out.toLocaleString() : <span className="text-gray-400">-</span>}</td>
            <td className={`${line} px-2 ${urgent(r) ? "font-bold text-red-700" : "text-gray-600"}`}>{daysText(r)}</td>
            <td className={`${line} px-2`}>{editButton(p, onEdit)}</td></tr>; })}</tbody>
        <tfoot className="sticky bottom-0 z-[2] bg-gray-50 font-bold"><tr><th scope="row" className="sticky left-0 z-[1] border-t border-gray-200 bg-gray-50 px-3 py-2 text-left">사이즈 합계</th>
          <td className="border-t border-gray-200">{totals.reduce((a, b) => a + b, 0).toLocaleString()}</td>{totals.map((t, i) => <td key={sizes[i]} className="border-t border-gray-200">{t.toLocaleString()}</td>)}
          <td className="border-t border-gray-200">{rows.reduce((n, r) => n + r.out, 0).toLocaleString()}</td><td colSpan={2} className="border-t border-gray-200" /></tr></tfoot>
      </table></div>
  </div>;
}

/** 제품마다 사이즈별 재고 막대그래프 한 칸씩 */
function Graphs({ rows, selected, onSelect, onEdit }: Props) {
  const scaleMax = Math.max(1, ...rows.flatMap((r) => r.product.variants.map((v) => v.stock)));
  return <ul aria-label="제품별 재고 그래프" className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">{rows.map((r) => <li key={r.product.id}
    className={`min-w-0 rounded-xl border p-3 ${r.product.id === selected ? "border-gray-900" : "border-gray-200"}`}>
    <div className="mb-1 flex items-start justify-between gap-2">
      <button type="button" className="min-w-0 text-left text-sm underline-offset-4 hover:underline" onClick={() => onSelect(r.product)}><b className="block truncate">{r.name}</b>
        <span className="block truncate text-xs text-gray-500">{[r.product.brand?.name, r.product.color].filter(Boolean).join(" · ") || "-"}</span></button>
      {editButton(r.product, onEdit)}</div>
    <p className="mb-1 text-xs text-gray-600">남은 재고 <b className="text-sm text-gray-900">{r.stock.toLocaleString()}개</b> · {DAYS}일 출고 {r.out.toLocaleString()}개 · <span className={urgent(r) ? "font-bold text-red-700" : ""}>{daysText(r)}</span></p>
    <SizeColumns label={`${r.name} 사이즈별 재고`} color="#475569" scaleMax={scaleMax} items={[...r.product.variants].sort((a, b) => sizeOrder(a.size) - sizeOrder(b.size))
      .map((v) => ({ id: v.size, size: v.size, value: v.stock, low: v.stock <= r.product.low_stock_threshold }))} />
  </li>)}</ul>;
}

export default function StockBoard({ products, refresh, selected, onSelect, onEdit }: {
  products: Product[]; refresh?: unknown; selected?: number; onSelect: (p: Product) => void; onEdit: (p: Product) => void;
}) {
  const { outgoing, error } = useOutgoing(refresh);
  const [view, setView] = useState("table");
  const [sort, setSort] = useState("out");
  const [brand, setBrand] = useState("");
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const brands = [...new Set(products.map(brandOf))].sort((a, b) => a.localeCompare(b, "ko"));
  const needle = query.trim().toLowerCase();
  const rows = products.map((p) => stockRow(p, outgoing)).filter((r) => (!brand || brandOf(r.product) === brand) && (!lowOnly || r.low > 0)
    && `${r.product.model ?? ""} ${r.product.name} ${r.product.color ?? ""} ${r.product.brand?.name ?? ""} ${r.product.item_type ?? ""}`.toLowerCase().includes(needle))
    .sort(sort === "out" ? byOut : sort === "stock" ? (a, b) => a.stock - b.stock || byName(a, b) : byName);
  const common = { selected, onSelect, onEdit };
  const groups = [["shoe", "신발"], ["goods", "용품"]] as const;

  return <section aria-label="제품별 재고" className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-extrabold">제품별 재고</h2>
      <ChipGroup label="보기 방식" options={[["table", "표"], ["graph", "그래프"]]} value={view} onChange={setView} /></div>
    <input type="search" aria-label="제품 검색" placeholder="모델명, 제품명, 브랜드, 색상 검색" className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm" value={query} onChange={(e) => setQuery(e.target.value)} />
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <ChipGroup label="정렬" options={[["out", "자주 나가는 순"], ["stock", "재고 적은 순"], ["name", "가나다순"]]} value={sort} onChange={setSort} />
      {brands.length > 1 && <ChipGroup label="브랜드" options={[["", "전체 브랜드"], ...brands.map((b) => [b, b] as const)]} value={brand} onChange={setBrand} />}
      <Switch label="부족한 제품만" checked={lowOnly} onChange={setLowOnly} />
    </div>
    {error && <p role="alert" className="text-sm text-red-700">출고량을 불러오지 못했습니다: {error}</p>}
    {view === "table" && <p className="flex flex-wrap items-center gap-3 text-xs text-gray-600"><span>칸의 숫자는 남은 재고입니다.</span>
      <span><b className="mr-1 rounded bg-red-50 px-1.5 py-0.5 text-red-700">5</b>부족 기준 이하</span><span><b className="mr-1 rounded bg-red-600 px-1.5 py-0.5 text-white">0</b>품절</span><span>· 취급 안 함</span></p>}
    {view === "graph" && <p className="flex flex-wrap items-center gap-3 text-xs text-gray-600"><span>모든 제품을 같은 눈금으로 그려 막대 높이를 서로 비교할 수 있습니다.</span>
      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-[#475569]" />충분</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-[#d03b3b]" />⚠ 부족 기준 이하</span></p>}
    {!rows.length ? <p className="py-6 text-center text-sm text-gray-500">{products.length ? "조건에 맞는 제품이 없습니다." : "등록된 제품이 없습니다."}</p>
      : view === "graph" ? <Graphs rows={rows} {...common} />
      : groups.map(([category, title]) => { const list = rows.filter((r) => r.product.category === category); return list.length > 0 && <Matrix key={category} title={title} rows={list} {...common} />; })}
  </section>;
}
