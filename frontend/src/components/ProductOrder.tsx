"use client";

import { useState } from "react";
import ReviewChanges from "@/components/HomepagePreview";
import { websiteApi, websiteImage, WebsiteProduct } from "@/lib/website";
import { moveItem, useDragSort } from "@/lib/useDragSort";

const button = "min-h-10 rounded-lg border bg-white px-4 py-2 text-sm font-bold disabled:opacity-50";

/** 홈페이지 상품 순서(sort) 또는 BEST 순위(best)를 끌어서 바꾼다. */
export default function ProductOrder({ kind, products, onClose, onSaved }: {
  kind: "sort" | "best"; products: WebsiteProduct[]; onClose: () => void; onSaved: () => void;
}) {
  const [original] = useState(() => kind === "sort" ? products : products.filter(p => p.is_best)
    .sort((a, b) => (a.best_rank ?? Infinity) - (b.best_rank ?? Infinity) || a.id - b.id));
  const [items, setItems] = useState(original);
  const unit = kind === "sort" ? "번째" : "위";
  const changes = items.flatMap((p, i) => {
    const before = original.indexOf(p);
    return before === i ? [] : [{ label: p.name, before: `${before + 1}${unit}`, after: `${i + 1}${unit}` }];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sort = useDragSort(items.length, (from, to) => setItems(list => moveItem(list, from, to)));

  async function save() {
    setBusy(true); setError("");
    try {
      await websiteApi("/product-order", { method: "PUT", body: JSON.stringify({ kind, ids: items.map(p => p.id) }) });
      onSaved();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <section aria-label={kind === "sort" ? "상품 순서" : "BEST 순위"} className="space-y-3 rounded-2xl border bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold">{kind === "sort" ? "상품 순서 바꾸기" : "BEST 순위 바꾸기"}</h2>
        <p className="text-xs text-gray-500">⠿ 손잡이를 위아래로 끌어 옮긴 뒤 저장하세요.{kind === "best" && " 상품 목록에서 BEST를 켠 상품만 나옵니다."}</p></div>
      <div className="flex gap-2"><button type="button" className={button} disabled={busy} onClick={onClose}>취소</button>
        <button type="button" className="min-h-10 rounded-lg bg-gray-900 px-5 text-sm font-bold text-white disabled:opacity-50" disabled={busy || !items.length} onClick={() => void save()}>{busy ? "저장 중…" : "순서 저장"}</button></div>
    </div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {items.length > 0 && <ReviewChanges changes={changes} draft={{ order: { kind, ids: items.map(p => p.id) } }} onReset={() => setItems(original)} onSave={() => void save()}
      pages={[{ label: kind === "sort" ? "상품 목록" : "BEST 목록", path: `/products?cat=${kind === "sort" ? "all" : "best"}` }, { label: "첫 화면", path: "/" }]} />}
    {!items.length && <p className="text-sm text-gray-500">표시할 상품이 없습니다.</p>}
    <ol className="space-y-1.5">{items.map((p, i) => <li key={p.id} {...sort.itemProps(i)} className={`flex items-center gap-3 rounded-lg border bg-white p-2 ${sort.itemClass(i)}`}>
      <button {...sort.handleProps(i, p.name)} className="h-11 w-11 shrink-0 cursor-grab rounded bg-gray-100 text-lg active:cursor-grabbing">⠿</button>
      <b className="w-7 shrink-0 text-center text-sm tabular-nums">{i + 1}</b>
      {p.image_url && <img draggable={false} src={websiteImage(p.image_url)} alt="" className="h-10 w-12 shrink-0 rounded object-contain" loading="lazy" />}
      <span className="min-w-0 flex-1 truncate text-sm">{p.name}{!p.is_active && <span className="ml-2 text-xs text-gray-500">비공개</span>}</span>
      {i > 0 && <button type="button" className="shrink-0 rounded-lg border px-2.5 py-2 text-xs" onClick={() => setItems(list => moveItem(list, i, 0))}>맨 위로</button>}
    </li>)}</ol>
  </section>;
}
