"use client";

import { useEffect, useMemo, useState } from "react";
import { api, Brand, GOODS_SIZES, Product, productImageSrc, productLabel, resizeImage, SHOE_SIZES, uploadProductImage, WORK_TYPE_LABEL } from "@/lib/api";
import { diffFields, won } from "@/lib/changes";
import { Draft, previewId } from "@/lib/homepagePreview";
import { websiteApi, WebsiteProduct } from "@/lib/website";
import ReviewChanges from "./HomepagePreview";
import { ChipGroup, ImageDropzone, SizePicker, Stepper } from "./Controls";

const input = "w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm bg-white";
const small = "rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-bold hover:border-gray-400 disabled:opacity-40";
const OTHER = "\u0000other";

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className="border-t border-gray-100 py-4 first:border-0 first:pt-0">
    <h3 className="mb-2 text-sm font-bold">{title}{note && <span className="ml-2 text-xs font-normal text-gray-500">{note}</span>}</h3>
    {children}
  </section>;
}

/** 이미 쓰던 값은 버튼으로 고르고, 새 값일 때만 입력한다. */
function ChipsOrText({ label, known, value, onChange }: { label: string; known: string[]; value: string; onChange: (value: string) => void }) {
  const [typing, setTyping] = useState(false);
  const options = [...new Set([...known, ...(value && !typing ? [value] : [])])];
  return <div className="space-y-2">
    <ChipGroup label={label} value={typing ? OTHER : value} options={[["", "없음"], ...options.map(o => [o, o] as const), [OTHER, "+ 직접 입력"]]}
      onChange={v => { setTyping(v === OTHER); onChange(v === OTHER ? "" : v); }} />
    {typing && <input autoFocus aria-label={`${label} 직접 입력`} placeholder={`${label} 입력`} maxLength={50} className={`${input} max-w-xs`} value={value} onChange={e => onChange(e.target.value)} />}
  </div>;
}

export default function ProductEditor({ product, products, brands, onBrandAdded, onClose, onSaved }: {
  product: Product | null; products: Product[]; brands: Brand[];
  onBrandAdded: (brand: Brand) => void; onClose: () => void; onSaved: (product: Product) => void;
}) {
  const [initial] = useState(() => ({
    category: product?.category ?? ("shoe" as Product["category"]),
    name: product?.name ?? "", model: product?.model ?? "", color: product?.color ?? "",
    work_type: product?.work_type ?? ("normal" as "light" | "normal"), item_type: product?.item_type ?? "",
    image_url: product?.image_url ?? "", brand_id: product?.brand ? String(product.brand.id) : "",
    low_stock_threshold: product?.low_stock_threshold ?? 10, base_price: product?.base_price ?? 0, memo: product?.memo ?? "",
  }));
  const [form, setForm] = useState(initial);
  const original = useMemo(() => Object.fromEntries((product?.variants ?? []).map(v => [v.size, v.stock])), [product]);
  const [initialSizes] = useState<string[]>(product ? product.variants.map(v => v.size) : SHOE_SIZES);
  const [sizes, setSizes] = useState(initialSizes);
  const [stocks, setStocks] = useState<Record<string, number>>(original);
  const [newBrand, setNewBrand] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [photo, setPhoto] = useState(""); // 홈페이지 미리보기에 넣을 사진 (data: 주소)
  // 연결된 홈페이지 상품. undefined: 확인 중, null: 아직 없음
  const [website, setWebsite] = useState<WebsiteProduct | null | undefined>(product ? undefined : null);
  const [resets, setResets] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);

  useEffect(() => {
    if (!product) return;
    let stale = false;
    websiteApi<WebsiteProduct[]>("/products").then(all => { if (!stale) setWebsite(all.find(p => p.inventory_product_id === product.id) ?? null); }).catch(() => {});
    return () => { stale = true; };
  }, [product]);

  const set = (change: Partial<typeof form>) => { setTouched(true); setForm(f => ({ ...f, ...change })); };
  const allSizes = form.category === "shoe" ? SHOE_SIZES : GOODS_SIZES;
  const shown = allSizes.filter(s => sizes.includes(s));
  const known = (key: "color" | "item_type") =>
    [...new Set([...(key === "item_type" ? ["옷", "스카프"] : []), ...products.filter(p => p.category === form.category).map(p => p[key])])]
      .filter((v): v is string => !!v).sort((a, b) => a.localeCompare(b, "ko"));
  const total = shown.reduce((n, s) => n + (stocks[s] ?? 0), 0);
  const image = preview || (product ? productImageSrc({ ...product, image_url: form.image_url || null }) : form.image_url);

  const brandName = (id: string) => brands.find(b => String(b.id) === id)?.name ?? "";
  const stockText = (names: string[], values: Record<string, number>) => names.filter(s => (stocks[s] ?? 0) !== (original[s] ?? 0)).map(s => `${s}: ${values[s] ?? 0}개`).join(", ");
  const snapshot = (f: typeof form, list: string[], values: Record<string, number>, picture: string) => ({ ...f,
    sizes: allSizes.filter(s => list.includes(s)), stock: stockText(shown, values), picture,
    work_type: f.category === "shoe" ? f.work_type : "", item_type: f.category === "goods" ? f.item_type : "" });
  const savedImage = product ? productImageSrc(product) ?? "" : "";
  const beforeSizes = form.category === initial.category ? initialSizes : allSizes;
  const changes = diffFields(snapshot(initial, beforeSizes, original, savedImage), snapshot(form, sizes, stocks, image ?? ""), [
    { key: "category", label: "구분", text: (v: string) => (v === "shoe" ? "신발" : "용품") },
    { key: "name", label: "제품명" }, { key: "model", label: "모델명" }, { key: "sizes", label: "사이즈", text: (v: string[]) => v.join(", ") },
    { key: "picture", label: "이미지", image: true }, { key: "brand_id", label: "브랜드", text: brandName },
    { key: "work_type", label: "작업 용도", text: (v: string) => WORK_TYPE_LABEL[v] ?? "" }, { key: "item_type", label: "품목" }, { key: "color", label: "색상" },
    { key: "stock", label: "재고 (홈페이지에 표시 안 됨)" }, { key: "low_stock_threshold", label: "부족재고 기준 (홈페이지에 표시 안 됨)", text: (v: number) => `${v}개` },
    { key: "base_price", label: "대리점가 (홈페이지에 표시 안 됨)", text: (v: number) => (v ? won(v) : "") }, { key: "memo", label: "메모 (홈페이지에 표시 안 됨)" },
  ]);
  const draft: Draft = { photo: photo || undefined, inventory: { id: product?.id ?? null, name: form.name.trim() || "제품명 없음",
    model: form.model.trim() || null, color: form.color.trim() || null, work_type: form.category === "shoe" ? form.work_type : null,
    item_type: form.category === "goods" ? form.item_type.trim() || null : null, image_url: form.image_url.trim() || null, has_image: product?.has_image ?? false,
    brand: form.brand_id ? { name: brandName(form.brand_id) } : null, variants: shown.map(size => ({ size })) } };
  const pages = [...(website === undefined ? [] : [{ label: "상품 상세", path: `/products/${previewId(website?.id ?? null)}` }]),
    { label: "상품 목록", path: "/products?cat=all" }, { label: "첫 화면", path: "/" }];

  async function chooseImage(f: File) {
    setTouched(true); setFile(f); setPreview(URL.createObjectURL(f)); setPhoto("");
    try {
      const blob = await resizeImage(f);
      const reader = new FileReader();
      reader.onload = () => setPhoto(String(reader.result));
      reader.readAsDataURL(blob);
    } catch (e) { setError((e as Error).message); }
  }
  function reset() {
    setForm(initial); setSizes(initialSizes); setStocks(original); setFile(null); setPreview(""); setPhoto("");
    setNewBrand(null); setError(""); setTouched(false); setResets(n => n + 1);
  }
  function close() {
    if (!saving && (!touched || confirm("저장하지 않은 변경 사항이 있습니다. 닫을까요?"))) onClose();
  }
  function chooseSizes(next: string[]) {
    // 재고가 남은 사이즈는 실수로 빠지지 않게 한다.
    const kept = allSizes.filter(s => next.includes(s) || (sizes.includes(s) && (original[s] ?? 0) > 0));
    setError(kept.length > next.length ? `재고가 있는 사이즈는 뺄 수 없습니다: ${kept.filter(s => !next.includes(s)).join(", ")}` : "");
    setTouched(true); setSizes(kept);
  }
  function setStock(size: string, stock: number) { setTouched(true); setStocks(s => ({ ...s, [size]: stock })); }
  function addAll(amount: number) {
    setTouched(true);
    setStocks(s => ({ ...s, ...Object.fromEntries(shown.map(size => [size, Math.max(0, (s[size] ?? 0) + amount)])) }));
  }
  async function addBrand() {
    if (!newBrand?.trim()) return;
    try {
      const brand = await api<Brand>("/brands", { method: "POST", body: JSON.stringify({ name: newBrand.trim() }) });
      onBrandAdded(brand); set({ brand_id: String(brand.id) }); setNewBrand(null); setError("");
    } catch (e) { setError((e as Error).message); }
  }

  async function save() {
    if (!form.name.trim()) { setError("제품명을 입력해주세요."); return; }
    if (!shown.length) { setError("사이즈를 하나 이상 선택해주세요."); return; }
    setSaving(true); setError("");
    const body = {
      name: form.name.trim(), model: form.model.trim() || null, color: form.color.trim() || null,
      work_type: form.category === "shoe" ? form.work_type : null,
      item_type: form.category === "goods" ? form.item_type.trim() || null : null,
      image_url: form.image_url.trim() || null, brand_id: form.brand_id ? Number(form.brand_id) : null,
      low_stock_threshold: form.low_stock_threshold, base_price: form.base_price || null, memo: form.memo.trim() || null,
    };
    try {
      let saved: Product;
      if (product) {
        const delta = Object.fromEntries(shown.map(s => [s, (stocks[s] ?? 0) - (original[s] ?? 0)]).filter(([, d]) => d !== 0));
        const add = shown.filter(s => !(s in original));
        const remove = Object.keys(original).filter(s => !shown.includes(s));
        const changed = add.length || remove.length || Object.keys(delta).length;
        saved = await api<Product>(`/products/${product.id}`, { method: "PATCH",
          body: JSON.stringify({ ...body, ...(changed && { sizes: { add, remove, stock_delta: delta } }) }) });
      } else {
        saved = await api<Product>("/products", { method: "POST", body: JSON.stringify({ ...body, category: form.category, sizes: shown,
          initial_stocks: Object.fromEntries(shown.map(s => [s, stocks[s] ?? 0])) }) });
      }
      if (file) {
        try { saved = await uploadProductImage(saved.id, file); }
        catch { alert("제품은 저장됐지만 이미지 업로드에 실패했습니다. 제품 수정에서 이미지를 다시 올려주세요."); }
      }
      onSaved(saved);
    } catch (e) { setError((e as Error).message); setSaving(false); }
  }

  return <div className="fixed inset-0 z-20 flex items-end justify-center bg-slate-900/45 md:items-center md:p-4">
    <div role="dialog" aria-modal="true" aria-label={product ? "제품 수정" : "제품 등록"} onKeyDown={e => { if (e.key === "Escape") close(); }}
      className="flex max-h-[94dvh] w-full max-w-3xl flex-col rounded-t-2xl bg-white md:rounded-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
        <h2 className="truncate text-lg font-extrabold">{product ? `제품 수정 — ${productLabel(product)}` : "제품 등록"}</h2>
        <button type="button" aria-label="닫기" className="h-10 w-10 shrink-0 rounded-lg text-lg hover:bg-gray-100" onClick={close}>✕</button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"><fieldset key={resets} disabled={saving} className="min-w-0">
        {!product && <Section title="구분"><ChipGroup label="구분" options={[["shoe", "신발"], ["goods", "용품"]]} value={form.category}
          onChange={v => { set({ category: v as Product["category"], color: "", item_type: "" }); setSizes(v === "shoe" ? SHOE_SIZES : GOODS_SIZES); setStocks({}); }} /></Section>}
        <Section title="이름">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs text-gray-500">제품명<input className={`${input} mt-1`} placeholder="예: 6인치 다이얼 안전화" maxLength={200} value={form.name} onChange={e => set({ name: e.target.value })} /></label>
            <label className="text-xs text-gray-500">모델명<input className={`${input} mt-1`} placeholder="예: AW-600D" maxLength={100} value={form.model} onChange={e => set({ model: e.target.value })} /></label>
          </div>
        </Section>
        <Section title="사이즈·재고" note={`${shown.length}개 사이즈 · 합계 ${total.toLocaleString()}개`}>
          <SizePicker sizes={allSizes} value={shown} onChange={chooseSizes} />
          {shown.length > 0 && <>
            <div className="mb-2 mt-4 flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs text-gray-500">선택한 사이즈 모두</span>
              {[-1, 1, 5, 10].map(n => <button key={n} type="button" className={small} onClick={() => addAll(n)}>{n > 0 ? `+${n}` : `−${-n}`}</button>)}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">{shown.map(size => {
              const diff = (stocks[size] ?? 0) - (original[size] ?? 0);
              return <div key={size} className={`rounded-xl border p-2 ${product && diff ? "border-gray-900" : "border-gray-200"}`}>
                <p className="mb-1 flex justify-between text-xs"><b>{size}</b>{product && diff !== 0 && <span className="tabular-nums text-gray-600">{original[size] ?? 0} → {stocks[size]}</span>}</p>
                <Stepper label={`${size} 재고`} value={stocks[size] ?? 0} onChange={v => setStock(size, v)} />
              </div>;
            })}</div>
          </>}
          {product && <p className="mt-2 text-xs text-gray-500">여기서 바꾼 재고는 실제 수량을 맞추는 용도이며 입출고 내역과 통계에 남지 않습니다. 납품·입고는 입고·출고 메뉴에서 등록하세요.</p>}
        </Section>
        <Section title="이미지">
          <ImageDropzone label={image ? "이미지 바꾸기" : "이미지 올리기"} onFiles={([f]) => void chooseImage(f)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {image && <img src={image} alt="제품 이미지 미리보기" className="max-h-36 rounded-lg object-contain" />}
          </ImageDropzone>
          <details className="mt-2 text-xs text-gray-500"><summary className="cursor-pointer">이미지 주소로 등록</summary>
            <input aria-label="이미지 주소" className={`${input} mt-2`} placeholder="https://..." value={form.image_url} onChange={e => set({ image_url: e.target.value })} />
            {product?.has_image && <p className="mt-1">업로드한 이미지가 있으면 주소보다 우선 표시됩니다.</p>}</details>
        </Section>
        <Section title="브랜드">
          <ChipGroup label="브랜드" options={[["", "미지정"], ...brands.map(b => [String(b.id), b.name] as const)]} value={form.brand_id} onChange={v => set({ brand_id: v })}>
            <button type="button" className={small} onClick={() => setNewBrand(b => (b === null ? "" : null))}>+ 새 브랜드</button></ChipGroup>
          {newBrand !== null && <div className="mt-2 flex max-w-sm gap-2"><input autoFocus aria-label="새 브랜드 이름" className={input} maxLength={100} value={newBrand}
            onChange={e => setNewBrand(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void addBrand(); }} />
            <button type="button" className={`${small} shrink-0`} onClick={() => void addBrand()}>추가</button></div>}
        </Section>
        {form.category === "shoe"
          ? <Section title="작업 용도"><ChipGroup label="작업 용도" options={[["light", "경작업용"], ["normal", "보통작업용"]]} value={form.work_type} onChange={v => set({ work_type: v as "light" | "normal" })} /></Section>
          : <Section title="품목"><ChipsOrText key={form.category} label="품목" known={known("item_type")} value={form.item_type} onChange={v => set({ item_type: v })} /></Section>}
        <Section title="색상"><ChipsOrText key={form.category} label="색상" known={known("color")} value={form.color} onChange={v => set({ color: v })} /></Section>
        <Section title="부족재고 기준" note="이 수량 이하이면 알림을 보냅니다">
          <div className="flex flex-wrap items-center gap-2"><Stepper label="부족재고 기준" value={form.low_stock_threshold} onChange={v => set({ low_stock_threshold: v })} />
            {[5, 10, 20, 30].map(n => <button key={n} type="button" className={small} onClick={() => set({ low_stock_threshold: n })}>{n}개</button>)}</div>
        </Section>
        <Section title="대리점가" note="0원이면 미입력으로 저장합니다">
          <div className="flex flex-wrap items-center gap-2"><Stepper label="대리점가" step={500} value={form.base_price} onChange={v => set({ base_price: v })} />
            {[1000, 5000, 10000].map(n => <button key={n} type="button" className={small} onClick={() => set({ base_price: form.base_price + n })}>+{n.toLocaleString()}</button>)}
            <button type="button" className={small} onClick={() => set({ base_price: 0 })}>지우기</button></div>
        </Section>
        <Section title="메모"><textarea aria-label="메모" className={`${input} min-h-20`} value={form.memo} onChange={e => set({ memo: e.target.value })} /></Section>
      </fieldset></div>
      <footer className="max-h-[50dvh] shrink-0 space-y-3 overflow-y-auto border-t border-gray-100 px-5 py-3">
        <ReviewChanges changes={changes} draft={draft} pages={pages} onReset={reset} onSave={() => void save()}
          note={website && !website.is_active ? "홈페이지 상품 관리에서 공개를 꺼 둔 제품이라 홈페이지에 나타나지 않습니다."
            : website ? "홈페이지 상품 관리에서 따로 고친 설명·이미지·분류는 여기서 바꿔도 그대로 유지됩니다." : undefined} />
        {error && <p role="alert" className="mb-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={close} disabled={saving} className="min-h-11 rounded-lg border border-gray-200 px-5 text-sm font-bold">취소</button>
          <button type="button" onClick={() => void save()} disabled={saving} className="min-h-11 rounded-lg bg-gray-900 px-6 text-sm font-bold text-white disabled:opacity-50">{saving ? "저장 중…" : product ? "저장" : "등록"}</button>
        </div>
      </footer>
    </div>
  </div>;
}
