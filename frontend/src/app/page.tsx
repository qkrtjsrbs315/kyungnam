"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BarList, SizeColumns } from "@/components/Bars";
import { ChipGroup } from "@/components/Controls";
import FrequentStock from "@/components/FrequentStock";
import { productQuery } from "@/components/FlowPanel";
import { FlowChart } from "@/components/MonthlyChart";
import SalesTrend, { SALES_COLOR, shortWon } from "@/components/SalesTrend";
import { api, kstDate, MOVE_LABEL, Movement, Overview, OverviewRow, Product, productLabel, won } from "@/lib/api";
import { periodLabel, periods, RANGES } from "@/lib/periods";
import { brandOf, sizeOrder, stockOf } from "@/lib/stock";

const STOCK_COLOR = "#475569";
const lowOf = (p: Product) => p.variants.filter((v) => v.stock <= p.low_stock_threshold);
const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((n, row) => n + value(row), 0);
const net = (r: OverviewRow) => r.out_amount - r.return_amount;
const count = (n: number) => `${n.toLocaleString()}개`;

function overviewUrl(range: string) {
  const first = periods(range)[0];
  return `/stats/overview?start=${first.length === 7 ? `${first}-01` : first}&end=${kstDate()}&unit=${range === "12m" ? "monthly" : "daily"}`;
}

function Card({ title, note, href, link = "자세히", wide, children }: {
  title: string; note?: string; href?: string; link?: string; wide?: boolean; children: React.ReactNode;
}) {
  return <section aria-label={title} className={`flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-4 ${wide ? "md:col-span-2" : ""}`}>
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h2 className="text-sm font-extrabold">{title}{note && <span className="ml-1.5 text-xs font-normal text-gray-500">{note}</span>}</h2>
      {href && <Link href={href} className="shrink-0 text-xs font-bold text-gray-500 underline-offset-4 hover:underline">{link} →</Link>}</div>
    {children}
  </section>;
}
/** 항목이 많아도 카드 높이는 그대로 두고 안에서 스크롤한다. */
const Scroll = ({ label, children }: { label: string; children: React.ReactNode }) =>
  <div role="region" aria-label={`${label} 목록`} tabIndex={0} className="max-h-60 overflow-y-auto">{children}</div>;

function Kpi({ label, value, title, sub, now, before, bad, href }: {
  label: string; value: string; title?: string; sub: string; now?: number; before?: number; bad?: boolean; href: string;
}) {
  const change = now !== undefined && before ? Math.round(((now - before) / Math.abs(before)) * 100) : null;
  return <Link href={href} title={title} className="min-w-0 rounded-2xl border border-gray-200 bg-white p-3.5 hover:border-gray-400">
    <p className="text-xs text-gray-500">{label}</p>
    <p className={`mt-1 truncate text-xl font-extrabold tabular-nums ${bad ? "text-red-600" : ""}`}>{bad && "⚠ "}{value}</p>
    <p className="mt-1 text-[11px] leading-4 text-gray-500">{change !== null && <b className="mr-1 text-gray-800">{change > 0 ? "▲" : change < 0 ? "▼" : "–"} {Math.abs(change)}%</b>}{sub}</p>
  </Link>;
}

type SortKey = "name" | "stock" | "low" | "in" | "out" | "rate" | "sales";
const COLUMNS: [SortKey, string][] = [["name", "제품"], ["stock", "남은 재고"], ["low", "부족 사이즈"], ["in", "입고"], ["out", "출고"], ["rate", "반품률"], ["sales", "순매출"]];

export default function DashboardPage() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [data, setData] = useState<{ range: string; overview: Overview } | null>(null);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [range, setRange] = useState("30");
  const [brand, setBrand] = useState("");
  const [productId, setProductId] = useState<number | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "sales", desc: true });
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { api<Product[]>("/products").then(setProducts).catch((e: Error) => setError(e.message)); }, []);
  useEffect(() => {
    let cancelled = false;
    api<Overview>(overviewUrl(range)).then((overview) => { if (!cancelled) { setData({ range, overview }); setError(""); } })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [range]);

  const all = useMemo(() => products ?? [], [products]);
  const brands = [...new Set(all.map(brandOf))].sort((a, b) => a.localeCompare(b, "ko"));
  const inBrand = all.filter((p) => !brand || brandOf(p) === brand);
  const chosen = productId === null ? inBrand : inBrand.filter((p) => p.id === productId);
  const filtered = brand !== "" || productId !== null;
  const recentQuery = filtered ? productQuery({ name: "", ids: chosen.map((p) => p.id) }) : "";
  const ready = products !== null;
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    api<Movement[]>(`/movements?limit=20${recentQuery}`).then((rows) => { if (!cancelled) setMoves(rows); }).catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [recentQuery, ready]);

  const ids = new Set(chosen.map((p) => p.id));
  const pick = <T extends { product_id: number }>(rows: T[] | undefined) => (rows ?? []).filter((r) => ids.has(r.product_id));
  const allRows = data?.overview.periods ?? [];
  const rows = pick(allRows), previous = pick(data?.overview.previous), today = pick(data?.overview.today);
  const shownRange = data?.range ?? range;
  const rangeLabel = RANGES.find(([v]) => v === shownRange)![1];
  const compare = shownRange === "12m" ? "작년 같은 기간 대비" : `이전 ${rangeLabel} 대비`;

  const trend = periods(shownRange).map((period) => {
    const list = rows.filter((r) => r.period === period);
    return { label: periodLabel(period), amount: sum(list, net), qty: sum(list, (r) => r.out_qty),
      in_qty: sum(list, (r) => r.in_qty), out_qty: sum(list, (r) => r.out_qty), return_qty: sum(list, (r) => r.return_qty) };
  });
  const sales = sum(rows, net), out = sum(rows, (r) => r.out_qty), returned = sum(rows, (r) => r.return_qty);
  const unpriced = sum(rows, (r) => r.unpriced_qty);
  const stock = sum(chosen, stockOf);
  const variants = chosen.flatMap((p) => p.variants.map((v) => ({ ...v, product: p, low: v.stock <= p.low_stock_threshold })));
  const low = variants.filter((v) => v.low).sort((a, b) => a.stock - b.stock || productLabel(a.product).localeCompare(productLabel(b.product), "ko") || sizeOrder(a.size) - sizeOrder(b.size));
  const soldOut = low.filter((v) => v.stock === 0).length;
  const noPrice = chosen.filter((p) => !p.base_price).length;

  // 제품을 골라도 다른 제품으로 바로 옮겨갈 수 있게 제품별 그래프와 표에는 모두 남겨 둔다.
  const table = inBrand.map((p) => {
    const mine = allRows.filter((r) => r.product_id === p.id);
    const outQty = sum(mine, (r) => r.out_qty);
    return { product: p, name: productLabel(p), stock: stockOf(p), low: lowOf(p).length, in: sum(mine, (r) => r.in_qty), out: outQty,
      rate: outQty ? sum(mine, (r) => r.return_qty) / outQty : 0, sales: sum(mine, net) };
  });
  const sorted = [...table].sort((a, b) => {
    const order = sort.key === "name" ? a.name.localeCompare(b.name, "ko") : a[sort.key] - b[sort.key];
    return (sort.desc ? -order : order) || b.out - a.out || a.name.localeCompare(b.name, "ko");
  });
  const bySize = new Map<string, number>();
  for (const v of variants) bySize.set(v.size, (bySize.get(v.size) ?? 0) + v.stock);
  const clients = new Map<number, { name: string; sales: number; out: number }>();
  for (const c of pick(data?.overview.clients)) {
    const entry = clients.get(c.client_id ?? 0) ?? { name: c.client_name, sales: 0, out: 0 };
    clients.set(c.client_id ?? 0, { ...entry, sales: entry.sales + c.sales_amount, out: entry.out + c.out_qty });
  }
  const bars = (value: (r: (typeof table)[number]) => number) => [...table].sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name, "ko"));
  const toggle = (id: number) => setProductId(id === productId ? null : id);
  const empty = <p className="text-sm text-gray-500">표시할 내역이 없습니다.</p>;

  return <div>
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-2xl font-extrabold">대시보드</h1>
      <Link href="/movements" className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-bold text-white">입고·출고 등록</Link>
    </div>
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <ChipGroup label="기간" options={RANGES} value={range} onChange={setRange} />
      {brands.length > 1 && <ChipGroup label="브랜드" options={[["", "전체 브랜드"], ...brands.map((b) => [b, b] as const)]} value={brand} onChange={(b) => { setBrand(b); setProductId(null); }} />}
      {filtered && <button type="button" className="min-h-10 text-sm font-bold underline underline-offset-4" onClick={() => { setBrand(""); setProductId(null); }}>전체 보기</button>}
    </div>
    {error && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">대시보드를 불러오지 못했습니다: {error}</p>}
    {!products || !data ? !error && <p role="status" className="text-sm text-gray-500">불러오는 중…</p> : <div className={data.range !== range ? "opacity-50" : ""}>
      <div aria-label="핵심 지표" role="group" className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi href="/sales" label={`${rangeLabel} 순매출`} value={`${shortWon(sales)}원`} title={won(sales)} now={sales} before={sum(previous, net)} sub={sum(previous, net) ? compare : "출고액 − 반품액"} />
        <Kpi href="/history" label={`${rangeLabel} 출고`} value={count(out)} now={out} before={sum(previous, (r) => r.out_qty)} sub={sum(previous, (r) => r.out_qty) ? compare : "이전 기간 내역 없음"} />
        <Kpi href="/products" label="남은 재고" value={count(stock)} sub={`제품 ${chosen.length}종`} />
        <Kpi href="/products" label="부족 사이즈" value={`${low.length.toLocaleString()}건`} bad={low.length > 0} sub={soldOut ? `품절 ${soldOut.toLocaleString()}건 포함` : "품절 없음"} />
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card wide title="매출 추이" note={`${rangeLabel} · 원`} href="/sales">
          <SalesTrend rows={trend} head={shownRange === "12m" ? "월" : "날짜"} />
          {unpriced > 0 && <p className="mt-2 text-xs text-amber-800">단가가 없는 출고 {count(unpriced)}는 매출에서 빠졌습니다.</p>}
        </Card>
        <Card title="부족·품절 사이즈" note={`${low.length}건`} href="/products" link="재고 채우기">
          {low.length ? <Scroll label="부족·품절 사이즈"><ul className="divide-y divide-gray-100 text-xs">{low.map((v) => <li key={v.id} className="flex items-center justify-between gap-2 py-2">
            <span className="min-w-0 truncate"><b title={productLabel(v.product)}>{v.product.model ?? v.product.name}</b> <span className="text-gray-500">{v.product.color}</span></span>
            <span className="flex shrink-0 items-center gap-2 tabular-nums"><b>{v.size}</b><span className={`w-20 rounded-full py-1 text-center font-bold ${v.stock === 0 ? "bg-red-600 text-white" : "bg-red-50 text-red-700"}`}>{v.stock === 0 ? "품절" : `${v.stock} / ${v.product.low_stock_threshold}개`}</span></span>
          </li>)}</ul></Scroll> : <p className="text-sm text-gray-500">부족한 사이즈가 없습니다.</p>}
        </Card>

        <div className="min-w-0 md:col-span-2 xl:col-span-3"><FrequentStock products={inBrand} selected={productId} onSelect={(p) => toggle(p.id)} /></div>
      </div>

      <button type="button" aria-expanded={more} className="my-3 min-h-11 w-full rounded-xl border border-gray-200 bg-white text-sm font-bold text-gray-600 hover:border-gray-400" onClick={() => setMore(!more)}>{more ? "간단히 보기 ▲" : "그래프 더 보기 ▼"}</button>
      {more && <><div className="mb-3">
      <select aria-label="제품" className="min-h-10 max-w-full rounded-lg border border-gray-200 bg-white px-3 text-sm font-bold sm:max-w-72" value={productId ?? ""} onChange={(e) => setProductId(e.target.value ? Number(e.target.value) : null)}>
        <option value="">전체 제품 ({inBrand.length})</option>
        {[...inBrand].sort((a, b) => productLabel(a).localeCompare(productLabel(b), "ko")).map((p) => <option key={p.id} value={p.id}>{productLabel(p)}{p.color ? ` (${p.color})` : ""}</option>)}
      </select>
      </div>
      <div aria-label="추가 지표" role="group" className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Kpi href="/sales" label="오늘 순매출" value={`${shortWon(sum(today, net))}원`} title={won(sum(today, net))} sub={`오늘 출고 ${count(sum(today, (r) => r.out_qty))} · 입고 ${count(sum(today, (r) => r.in_qty))}`} />
        <Kpi href="/history" label="반품률" value={out ? `${((returned / out) * 100).toFixed(1)}%` : "-"} sub={`${rangeLabel} 반품 ${count(returned)}`} />
        <Kpi href="/products" label="재고 금액" value={`${shortWon(sum(chosen, (p) => stockOf(p) * (p.base_price ?? 0)))}원`} sub={noPrice ? `대리점가 기준 · 미입력 ${noPrice}종 제외` : "대리점가 기준"} />
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="제품별 남은 재고" note="⚠ 부족 사이즈 있음" href="/products">
          {table.length ? <Scroll label="제품별 남은 재고"><BarList full label="제품별 남은 재고" color={STOCK_COLOR} selected={productId} onSelect={toggle}
            items={bars((r) => r.stock).map((r) => ({ id: r.product.id, name: r.name, note: r.product.color ?? undefined, value: r.stock, low: r.low > 0 }))} /></Scroll> : empty}
        </Card>
        <Card wide title="입출고 추이" note={`${rangeLabel} · 개`} href="/history">
          <FlowChart compact rows={trend} head={shownRange === "12m" ? "월" : "날짜"} empty="이 기간의 입출고 내역이 없습니다." /></Card>
        <Card title="거래처별 순매출" note={rangeLabel} href="/clients">
          {clients.size ? <Scroll label="거래처별 순매출"><BarList full label="거래처별 순매출" color={SALES_COLOR} format={(v) => `${shortWon(v)}원`}
            items={[...clients].sort(([, a], [, b]) => b.sales - a.sales || b.out - a.out).map(([id, c]) => ({ id, name: c.name, note: `출고 ${count(c.out)}`, value: c.sales }))} /></Scroll> : empty}</Card>

        <Card title="제품별 순매출" note={rangeLabel} href="/sales">
          {table.some((r) => r.sales > 0) ? <Scroll label="제품별 순매출"><BarList full label="제품별 순매출" color={SALES_COLOR} selected={productId} onSelect={toggle} format={(v) => `${shortWon(v)}원`}
            items={bars((r) => r.sales).filter((r) => r.sales !== 0).map((r) => ({ id: r.product.id, name: r.name, note: `출고 ${count(r.out)}`, value: r.sales }))} /></Scroll> : empty}</Card>
        <Card wide title="사이즈별 남은 재고" note={productId === null ? "합계" : "⚠ 부족 기준 이하"} href="/products">
          {bySize.size ? <SizeColumns label="사이즈별 남은 재고" color={STOCK_COLOR} items={[...bySize].sort(([a], [b]) => sizeOrder(a) - sizeOrder(b))
            .map(([size, value]) => ({ id: size, size, value, low: productId !== null && low.some((v) => v.size === size) }))} /> : empty}</Card>

        <Card wide title="제품별 현황" note={`${rangeLabel} · 제목을 누르면 정렬`} href="/products">
          <div role="region" aria-label="제품별 현황 목록" tabIndex={0} className="max-h-80 overflow-auto"><table className="w-full whitespace-nowrap text-xs tabular-nums">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_#e5e7eb]"><tr>{COLUMNS.map(([key, label]) => <th key={key} aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"} className={key === "name" ? "text-left" : "text-right"}>
              <button type="button" className={`min-h-9 px-2 ${sort.key === key ? "font-extrabold" : "font-normal text-gray-500"}`} onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : key !== "name" })}>{label}{sort.key === key && (sort.desc ? " ▼" : " ▲")}</button></th>)}</tr></thead>
            <tbody>{sorted.map((r) => <tr key={r.product.id} className={`border-t border-gray-100 text-right ${r.product.id === productId ? "bg-gray-100" : ""}`}>
              <th scope="row" className="max-w-44 truncate px-2 py-2 text-left sm:max-w-none"><button type="button" aria-pressed={r.product.id === productId} className="text-left underline-offset-4 hover:underline" onClick={() => toggle(r.product.id)}>{r.name}</button> <span className="font-normal text-gray-500">{r.product.color}</span></th>
              <td className="px-2 font-bold">{count(r.stock)}</td><td className={`px-2 ${r.low ? "font-bold text-red-600" : "text-gray-500"}`}>{r.low ? `⚠ ${r.low}` : "-"}</td>
              <td className="px-2">{r.in.toLocaleString()}</td><td className="px-2">{r.out.toLocaleString()}</td><td className="px-2">{r.out ? `${(r.rate * 100).toFixed(1)}%` : "-"}</td><td className="px-2 font-bold">{won(r.sales)}</td></tr>)}</tbody>
          </table></div></Card>
        <Card title="최근 입출고" href="/history">
          {moves.length ? <div role="region" aria-label="최근 입출고 목록" tabIndex={0} className="max-h-80 divide-y divide-gray-100 overflow-y-auto">{moves.map((m) => <div key={m.id} className="flex justify-between gap-2 py-2 text-xs">
            <div className="min-w-0"><b className="block truncate">{m.product_model ?? m.product_name} · {m.variant.size}</b>
              <span className="text-gray-500">{m.client?.name ?? m.memo ?? "거래처 없음"} · {new Date(m.created_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></div>
            <b className={`shrink-0 tabular-nums ${m.type === "out" ? "text-red-600" : "text-emerald-700"}`}>{MOVE_LABEL[m.type]} {m.type === "out" ? "−" : "+"}{m.qty.toLocaleString()}</b></div>)}</div> : empty}</Card>
      </div>
      </>}
    </div>}
  </div>;
}
