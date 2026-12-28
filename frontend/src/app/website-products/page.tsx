"use client";

import { ChipGroup, SizePicker, Stepper, Switch, ToggleChips } from "@/components/Controls";
import ReviewChanges from "@/components/HomepagePreview";
import ProductOrder from "@/components/ProductOrder";
import WebsiteImagesEditor from "@/components/WebsiteImagesEditor";
import { useCallback, useEffect, useState } from "react";
import { api, Product, productImageSrc, productLabel } from "@/lib/api";
import { categoryNames, diffFields, onOff, subcategoryName, won } from "@/lib/changes";
import { previewId } from "@/lib/homepagePreview";
import { websiteApi, websiteImage, WebsiteProduct, WEBSITE_CATEGORIES, WEBSITE_SUBCATEGORIES, syncWebsiteProducts } from "@/lib/website";

const empty = (): Omit<WebsiteProduct, "id"> => ({ name: "", inventory_product_id: null, description: "", price: 0,
  categories: [], subcategory: "", image_url: "", image_urls: [], detail_image_urls: [], display_sizes: [], store_url: "", is_active: true,
  is_best: false, best_rank: null, is_new: false, sort_order: 0, sales_count: 0, review_count: 0 });
const FIELDS: Parameters<typeof diffFields<Omit<WebsiteProduct, "id">>>[2] = [
  { key: "inventory_product_id", label: "연결한 재고 제품", text: (v: number | null) => (v ? `제품 #${v}` : "") },
  { key: "name", label: "상품명" }, { key: "price", label: "판매가격", text: won }, { key: "categories", label: "분류", text: categoryNames },
  { key: "display_sizes", label: "표시할 사이즈", text: (v: string[]) => v.join(", ") || "전체" }, { key: "subcategory", label: "기능 분류", text: subcategoryName },
  { key: "description", label: "상품 설명" }, { key: "store_url", label: "스마트스토어 구매 링크" },
  { key: "image_url", label: "대표 이미지", image: true }, { key: "image_urls", label: "촬영 사진", image: true }, { key: "detail_image_urls", label: "상세설명 이미지", image: true },
  { key: "is_active", label: "홈페이지 공개", text: onOff }, { key: "is_best", label: "BEST", text: onOff }, { key: "is_new", label: "NEW", text: onOff },
  { key: "sales_count", label: "판매량", text: (v: number) => `${v ?? 0}개` }, { key: "review_count", label: "리뷰 수", text: (v: number) => `${v ?? 0}개` },
];
const input = "w-full border border-gray-300 rounded-lg p-2.5 bg-white";
const button = "border rounded-lg px-4 py-2 bg-white disabled:opacity-50";

export default function WebsiteProductsPage() {
  const [products, setProducts] = useState<WebsiteProduct[]>([]);
  const [inventory, setInventory] = useState<Product[]>([]);
  const [editing, setEditing] = useState<number | null | undefined>(undefined);
  const [form, setForm] = useState(empty);
  const [original, setOriginal] = useState(empty); // 수정을 시작할 때의 내용
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [warning, setWarning] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [ordering, setOrdering] = useState<"sort" | "best" | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const p = await websiteApi<WebsiteProduct[]>("/products");
      setProducts(p); setLoaded(true);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  const refreshInventory = useCallback(async () => {
    try { setInventory(await api<Product[]>("/products", { signal: AbortSignal.timeout(30000) })); }
    catch { setWarning("재고 제품 정보를 불러오지 못했습니다. 기존 홈페이지 상품은 계속 관리할 수 있습니다."); }
  }, []);
  const sync = useCallback(async () => {
    setSyncing(true); setWarning("");
    try { await syncWebsiteProducts(); await load(); await refreshInventory(); }
    catch (e) { setWarning(`재고 동기화에 실패했습니다. 기존 상품은 유지됩니다. ${(e as Error).message}`); }
    finally { setSyncing(false); }
  }, [load, refreshInventory]);
  useEffect(() => { void load(); void refreshInventory(); }, [load, refreshInventory]);

  function edit(p?: WebsiteProduct) {
    setOrdering(null);
    setEditing(p?.id ?? null);
    const start = p ? { ...p, detail_image_urls: p.detail_image_urls ?? [], display_sizes: p.display_sizes ?? [], best_rank: p.best_rank ?? null, sales_count: p.sales_count ?? 0, review_count: p.review_count ?? 0 } : empty();
    setForm(start); setOriginal(start);
    setError(""); setMessage("");
    // 수정 폼은 긴 목록 위에 열리므로 화면 맨 위로 이동한다.
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  // display_sizes가 비어 있으면 등록된 사이즈 전체를 표시한다. 전부 체크하면 다시 빈 값(전체)으로 저장한다.
  const availableSizes = form.available_sizes ?? [];
  const chosenSizes = availableSizes.filter(s => form.display_sizes.includes(s));
  const shownSizes = chosenSizes.length ? chosenSizes : availableSizes;
  function chooseSizes(next: string[]) {
    if (!next.length) { setError("사이즈를 하나 이상 선택해 주세요."); return; }
    setError("");
    setForm(f => ({ ...f, display_sizes: next.length === availableSizes.length ? [] : next }));
  }
  /** 목록에서 공개·BEST·NEW 를 바로 켜고 끈다. */
  async function toggle(p: WebsiteProduct, key: "is_active" | "is_best" | "is_new") {
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await websiteApi<WebsiteProduct>(`/products/${p.id}`, { method: "PUT", body: JSON.stringify({ ...p, [key]: !p[key] }) });
      setProducts(all => all.map(x => x.id === p.id ? { ...x, ...saved } : x));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function importInventory(id: number | null) {
    const p = inventory.find(p => p.id === id);
    setForm(f => ({ ...f, inventory_product_id: id, ...(p ? {
      name: [p.brand?.name, productLabel(p)].filter(Boolean).join(" · "),
      image_url: productImageSrc(p) || f.image_url,
    } : {}) }));
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      await websiteApi(editing === null ? "/products" : `/products/${editing}`, {
        method: editing === null ? "POST" : "PUT", body: JSON.stringify(form),
      });
      setEditing(undefined); await load(); setMessage("홈페이지에 상품 정보를 반영했습니다.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h1 className="text-2xl font-extrabold">홈페이지 상품 관리</h1>
        <p className="text-sm text-gray-500 mt-1">재고관리에서 등록한 제품이 자동으로 표시됩니다. 여기서는 판매가격·설명·이미지·BEST·노출 여부를 설정합니다.</p></div>
      <div className="flex gap-2"><a className={button} href="https://kyungnam-order.vercel.app/products" target="_blank" rel="noreferrer">홈페이지 보기</a>
        <a className={button} href="/products">재고 제품 등록</a></div>
    </div>
    {error && <p role="alert" className="bg-red-50 text-red-700 p-3 rounded-lg">{error}</p>}
    {warning && <p role="alert" className="bg-amber-50 text-amber-800 p-3 rounded-lg">{warning}</p>}
    {message && <p role="status" className="bg-green-50 text-green-800 p-3 rounded-lg">{message}</p>}
    {editing !== undefined && <form onSubmit={save} className="bg-white border rounded-2xl p-5 space-y-4">
      <h2 className="font-bold text-lg">{editing === null ? "상품 등록" : "상품 수정"}</h2>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block">연결할 재고 제품
          <select className={input} disabled={form.inventory_product_id !== null} value={form.inventory_product_id ?? ""} onChange={e => importInventory(e.target.value ? Number(e.target.value) : null)}>
            <option value="">연결 없음 (홈페이지 전용 상품)</option>
            {form.inventory_product_id && !inventory.some(p => p.id === form.inventory_product_id) && <option value={form.inventory_product_id}>재고 제품 #{form.inventory_product_id}</option>}
            {inventory.map(p => <option key={p.id} value={p.id} disabled={products.some(w => w.inventory_product_id === p.id && w.id !== editing)}>
              {p.brand?.name} · {productLabel(p)}{products.some(w => w.inventory_product_id === p.id && w.id !== editing) ? " (연결됨)" : ""}</option>)}
          </select>
        </label>
        {form.inventory_product_id && <button type="button" className={button} onClick={() => importInventory(form.inventory_product_id)}>재고 제품의 이름·대표 이미지 다시 가져오기</button>}
        <p className="text-xs text-gray-500">재고 제품을 선택하면 이름과 대표 이미지를 가져옵니다. 대리점가와 홈페이지 판매가격은 별도로 관리합니다.</p>
        <div className="grid md:grid-cols-2 gap-4">
          <label>홈페이지 상품명<input required className={input} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
          <div><p>판매가격 (원)</p><div className="flex flex-wrap items-center gap-2"><Stepper label="판매가격" step={1000} value={form.price} onChange={price => setForm({ ...form, price })} />
            {[1000, 5000, 10000].map(n => <button key={n} type="button" className="rounded-lg border bg-white px-3 py-2 text-xs font-bold" onClick={() => setForm(f => ({ ...f, price: f.price + n }))}>+{n.toLocaleString()}</button>)}</div></div>
        </div>
        <div><p className="mb-1.5">분류</p><ToggleChips label="분류" options={Object.entries(WEBSITE_CATEGORIES)} value={form.categories} onChange={categories => setForm({ ...form, categories })} /></div>
        <fieldset className="rounded-xl border border-gray-200 p-4">
          <legend className="px-1 font-bold">홈페이지에 표시할 사이즈</legend>
          {availableSizes.length ? <>
            <SizePicker sizes={availableSizes} value={shownSizes} onChange={chooseSizes} />
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-gray-500">
              <span>{chosenSizes.length ? `${shownSizes.length}개 표시 / 등록 ${availableSizes.length}개` : "등록된 사이즈를 모두 표시합니다."} 선택하지 않은 사이즈는 홈페이지 상품 상세와 발주 문의에서 숨겨집니다.</span>
              {form.display_sizes.length > 0 && <button type="button" className="underline" onClick={() => setForm(f => ({ ...f, display_sizes: [] }))}>전체 표시로 되돌리기</button>}
            </div>
          </> : <p className="text-sm text-gray-500">재고관리에 등록된 사이즈가 없습니다. 재고 제품에 사이즈를 등록하면 여기서 표시할 사이즈를 고를 수 있습니다.</p>}
        </fieldset>
        <div><p className="mb-1.5">기능 분류</p><ChipGroup label="기능 분류" options={[["", "없음"], ...Object.entries(WEBSITE_SUBCATEGORIES)]} value={form.subcategory} onChange={subcategory => setForm({ ...form, subcategory })} /></div>
        <label className="block">상품 설명<textarea rows={6} className={input} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        <label className="block">스마트스토어 구매 링크<input type="url" className={input} value={form.store_url} onChange={e => setForm({ ...form, store_url: e.target.value })} /></label>
        <WebsiteImagesEditor value={form} onChange={images => setForm(f => ({...f, ...images}))} onBusy={setBusy} onError={setError} />
        <div className="flex flex-wrap gap-5">{([['is_active', '홈페이지 공개'], ['is_best', 'BEST'], ['is_new', 'NEW']] as const).map(([key, label]) =>
          <Switch key={key} label={label} checked={form[key]} onChange={v => setForm(f => ({ ...f, [key]: v }))} />)}</div>
        <div className="grid gap-3 sm:grid-cols-2">{([["sales_count", "판매량 (판매인기순)"], ["review_count", "리뷰 수 (리뷰많은순)"]] as const).map(([key, label]) =>
          <label key={key} className="block">{label}<input type="number" min={0} inputMode="numeric" className={input} value={form[key] ?? 0}
            onChange={e => setForm(f => ({ ...f, [key]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} /></label>)}</div>
        <p className="text-xs text-gray-500">판매량과 리뷰 수는 스마트스토어 숫자를 넣으면 홈페이지 정렬에 쓰입니다. 색상별 숫자는 합산됩니다.</p>
        <p className="text-xs text-gray-500">상품 순서와 BEST 순위는 목록 위의 순서 바꾸기 버튼에서 끌어서 정합니다.</p>
        <ReviewChanges changes={diffFields(original, form, FIELDS)} draft={{ product: { ...form, id: editing } }} onReset={() => setForm(original)}
          pages={[{ label: "상품 상세", path: `/products/${previewId(editing)}` }, { label: "상품 목록", path: "/products?cat=all" }, { label: "첫 화면", path: "/" }]}
          note={form.is_active ? undefined : "홈페이지 공개가 꺼져 있어 저장하면 이 상품은 홈페이지에 나타나지 않습니다."} />
        <div className="flex gap-2"><button type="submit" className="bg-gray-900 text-white rounded-lg px-5 py-2">{busy ? "저장 중…" : "저장"}</button>
          <button type="button" className={button} onClick={() => setEditing(undefined)}>닫기</button></div>
      </fieldset>
    </form>}
    {ordering && <ProductOrder key={ordering} kind={ordering} products={products} onClose={() => setOrdering(null)}
      onSaved={() => { setOrdering(null); setMessage("홈페이지에 순서를 반영했습니다."); void load(); }} />}
    <div className="bg-white border rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap gap-2"><input placeholder="상품명 검색" aria-label="상품명 검색" className={input} value={query} onChange={e => setQuery(e.target.value)} /><button className={button} onClick={() => void load()} disabled={busy || loading || syncing}>목록 새로고침</button><button className={button} onClick={() => void sync()} disabled={busy || syncing || loading}>{syncing ? "재고 동기화 중…" : "재고 상품 동기화"}</button></div>
      <div className="flex flex-wrap gap-2">{([["sort", "↕ 상품 순서 바꾸기"], ["best", "★ BEST 순위 바꾸기"]] as const).map(([kind, label]) =>
        <button key={kind} className={button} disabled={busy || loading || !loaded} onClick={() => { setEditing(undefined); setMessage(""); setOrdering(kind); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{label}</button>)}</div>
      {loading && <p role="status">상품 목록을 불러오는 중…</p>}
      {loaded && <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th>상품</th><th>재고 연결</th><th>판매가격</th><th>표시</th><th>관리</th></tr></thead>
        <tbody>{products.filter(p => p.name.toLowerCase().includes(query.toLowerCase())).map(p => <tr key={p.id} className="border-t">
          <td className="py-4"><div className="flex items-center gap-3">{p.image_url && <img src={websiteImage(p.image_url)} alt="" className="h-14 w-16 rounded border object-contain" loading="lazy" />}<div>{p.name}<p className="mt-1 text-xs text-gray-500">촬영 {p.image_urls.length + (p.image_url ? 1 : 0)}장 · 상세 {p.detail_image_urls?.length ?? 0}장</p></div></div></td><td>{p.inventory_product_id ? `제품 #${p.inventory_product_id}` : "홈페이지 전용"}</td><td>{p.price.toLocaleString()}원</td><td><div className="flex min-w-40 flex-wrap gap-1">{([["is_active", "공개"], ["is_best", "BEST"], ["is_new", "NEW"]] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={p[key]} aria-label={`${p.name} ${label}`} disabled={busy} onClick={() => void toggle(p, key)}
              className={`min-h-9 rounded-lg border px-2.5 text-xs font-bold disabled:opacity-50 ${p[key] ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-400"}`}>{label}</button>)}</div></td>
          <td><button className={button} onClick={() => edit(p)} disabled={busy}>수정</button></td></tr>)}</tbody></table>
          {!products.length && <p className="py-5">등록된 홈페이지 상품이 없습니다.</p>}</div>}
    </div>
  </div>;
}
