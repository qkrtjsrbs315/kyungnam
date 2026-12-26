"use client";

import { useCallback, useEffect, useState } from "react";
import { prepare } from "@/components/WebsiteImagesEditor";
import ReviewChanges, { PreviewPage } from "@/components/HomepagePreview";
import { Change, diffFields, diffItems } from "@/lib/changes";
import { HOMEPAGE, homepageImage, WEBSITE_API, websiteApi } from "@/lib/website";

type Banner = { title: string; text: string; alt: string; to: string; image_url: string; mobile_image_url: string };
type Feature = { title: string; ko: string; desc: string };
type Site = { company: Record<string, string>; banners: Banner[]; features: Feature[] };
type Section = keyof Site;

const COMPANY_FIELDS = [
  ["company", "상호명"], ["representative", "대표자"], ["businessNumber", "사업자등록번호"], ["mailOrderNumber", "통신판매업신고번호"],
  ["phone", "전화"], ["fax", "팩스"], ["email", "이메일"], ["address", "주소"],
  ["naverStoreUrl", "스마트스토어 주소"], ["instagramUrl", "인스타그램 주소"],
] as const;
const LINKS = [["/products?cat=all", "전체상품"], ["/products?cat=best", "BEST"], ["/products?cat=new", "NEW"], ["/products?cat=dial", "다이얼"],
  ["/products?cat=lace", "끈"], ["/products?cat=velcro", "벨크로"], ["/catalog", "카탈로그"], ["/notice", "공지사항"], ["/order", "발주문의"]];
const input = "mt-1 w-full rounded-lg border border-gray-300 bg-white p-2.5 text-sm";
const button = "rounded-lg border bg-white px-3 py-2 text-xs disabled:opacity-40";
const card = "space-y-4 rounded-2xl border bg-white p-5";

const PAGES: Record<Section, PreviewPage[]> = {
  banners: [{ label: "첫 화면", path: "/" }],
  company: [{ label: "하단 회사정보", path: "/", focus: "footer" }],
  features: [{ label: "기능 소개", path: "/", focus: "features" }],
};
function changesOf(section: Section, saved: Site, site: Site): Change[] {
  if (section === "company") return diffFields(saved.company, site.company, COMPANY_FIELDS.map(([key, label]) => ({ key, label })));
  if (section === "features") return diffItems(saved.features, site.features,
    [{ key: "title", label: "영문 제목" }, { key: "ko", label: "한글 제목" }, { key: "desc", label: "설명" }], "소개");
  return diffItems(saved.banners, site.banners, [{ key: "title", label: "제목" }, { key: "text", label: "설명" }, { key: "to", label: "이동할 주소" },
    { key: "alt", label: "이미지 설명" }, { key: "image_url", label: "PC용 이미지", image: true }, { key: "mobile_image_url", label: "모바일용 이미지", image: true }], "배너");
}

export default function WebsiteSettingsPage() {
  const [site, setSite] = useState<Site | null>(null);
  const [saved, setSaved] = useState<Site | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [active, setActive] = useState<Section | null>(null); // 안내 문구를 표시할 구역

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`${WEBSITE_API}/api/site`, { cache: "no-store", signal: AbortSignal.timeout(35000) });
      if (!response.ok) throw new Error();
      const data: Site = await response.json();
      setSite(data); setSaved(data);
    } catch { setError("홈페이지 설정을 불러오지 못했습니다. 잠시 후 다시 시도해주세요."); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const dirty = (section: Section) => JSON.stringify(site?.[section]) !== JSON.stringify(saved?.[section]);
  const anyDirty = site !== null && (["company", "banners", "features"] as const).some(dirty);
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  async function save(e: React.FormEvent, section: Section, label: string) {
    e.preventDefault();
    if (!site) return;
    setActive(section);
    if (section === "banners" && site.banners.some(b => !b.image_url)) { setMessage(""); setError("배너마다 PC용 이미지를 등록해주세요."); return; }
    setBusy(section); setError(""); setMessage("");
    try {
      // 편집한 구역만 보내 다른 구역의 저장하지 않은 내용은 그대로 둔다.
      const result = await websiteApi<Site>("/site", { method: "PUT", body: JSON.stringify({ [section]: site[section] }) });
      setSite(s => s && { ...s, [section]: result[section] });
      setSaved(s => s && { ...s, [section]: result[section] });
      setMessage(`${label} 내용을 홈페이지에 반영했습니다.`);
    } catch (err) {
      const text = (err as Error).message;
      setError(text.includes("(422)") ? "입력 내용을 확인해주세요. 링크는 / 또는 https:// 로 시작해야 합니다." : text);
    } finally { setBusy(""); }
  }
  async function upload(index: number, key: "image_url" | "mobile_image_url", file: File) {
    setActive("banners"); setBusy("upload"); setError(""); setMessage("");
    try {
      const body = new FormData();
      body.append("file", await prepare(file, false));
      const { url } = await websiteApi<{ url: string }>("/upload", { method: "POST", body });
      setBanner(index, { [key]: url });
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(""); }
  }
  const setBanner = (index: number, change: Partial<Banner>) =>
    setSite(s => s && { ...s, banners: s.banners.map((b, i) => (i === index ? { ...b, ...change } : b)) });
  const setFeature = (index: number, change: Partial<Feature>) =>
    setSite(s => s && { ...s, features: s.features.map((f, i) => (i === index ? { ...f, ...change } : f)) });
  function moveBanner(from: number, to: number) {
    setSite(s => {
      if (!s) return s;
      const banners = [...s.banners];
      [banners[from], banners[to]] = [banners[to], banners[from]];
      return { ...s, banners };
    });
  }
  const saveButton = (section: Section) => site && saved && <div className="space-y-3">
    <ReviewChanges changes={changesOf(section, saved, site)} draft={{ site: { [section]: site[section] } }} pages={PAGES[section]}
      onReset={() => setSite({ ...site, [section]: saved[section] })} />
    {active === section && error && <p role="alert" className="w-full rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {active === section && message && <p role="status" className="w-full rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</p>}
    <button type="submit" className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40" disabled={!dirty(section)}>{busy === section ? "저장 중…" : "저장"}</button></div>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-extrabold">배너·회사정보</h1>
        <p className="mt-1 text-sm text-gray-500">홈페이지 첫 화면의 배너와 기능 소개, 하단 회사 정보를 수정합니다. 구역별로 저장하면 바로 공개됩니다.</p></div>
      <a className="rounded-lg border bg-white px-4 py-2" href={HOMEPAGE} target="_blank" rel="noreferrer">홈페이지 보기</a>
    </div>
    {!site && error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
    {!site ? (error ? <button className={button} onClick={() => void load()}>다시 불러오기</button> : <p role="status">불러오는 중…</p>) : <>
      <form onSubmit={e => void save(e, "banners", "배너")} className={card}><fieldset disabled={busy !== ""} className="space-y-4">
        <h2 className="text-lg font-bold">메인 배너 <span className="text-sm font-normal text-gray-500">({site.banners.length}/10)</span></h2>
        <p className="text-xs text-gray-500">권장 크기는 PC 1440×960(가로 3:2), 모바일 960×1440(세로 2:3)입니다. 배너를 모두 삭제하면 배너 영역이 표시되지 않습니다.</p>
        {site.banners.map((b, i) => <div key={i} className="space-y-3 rounded-xl border bg-gray-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{i + 1}번 배너</h3><div className="flex gap-1">
            <button type="button" className={button} disabled={i === 0} onClick={() => moveBanner(i, i - 1)}>앞으로</button>
            <button type="button" className={button} disabled={i === site.banners.length - 1} onClick={() => moveBanner(i, i + 1)}>뒤로</button>
            <button type="button" className={`${button} text-red-600`} onClick={() => setSite({ ...site, banners: site.banners.filter((_, n) => n !== i) })}>삭제</button></div></div>
          <div className="grid gap-4 md:grid-cols-2">{([["image_url", "PC용 이미지"], ["mobile_image_url", "모바일용 이미지 (없으면 PC용 사용)"]] as const).map(([key, label]) => <div key={key} className="space-y-2 text-sm">
            <p>{label}</p>
            {b[key] ? <img src={homepageImage(b[key])} alt={`${i + 1}번 배너 ${label}`} className="h-40 w-full rounded border bg-white object-contain" /> : <div className="flex h-40 items-center justify-center rounded border border-dashed bg-white text-xs text-gray-400">이미지 없음</div>}
            <input type="file" aria-label={`${i + 1}번 배너 ${label} 업로드`} className="block max-w-full text-xs" accept="image/jpeg,image/png,image/webp" onChange={e => { const file = e.target.files?.[0]; if (file) void upload(i, key, file); e.target.value = ""; }} />
            {key === "mobile_image_url" && b[key] && <button type="button" className={button} onClick={() => setBanner(i, { mobile_image_url: "" })}>모바일 이미지 제거</button>}
          </div>)}</div>
          <div className="grid gap-3 text-sm md:grid-cols-2">
            <label>제목<input required maxLength={100} className={input} value={b.title} onChange={e => setBanner(i, { title: e.target.value })} /></label>
            <label>설명<input maxLength={300} className={input} value={b.text} onChange={e => setBanner(i, { text: e.target.value })} /></label>
            <label>버튼을 누르면 이동할 주소<input required maxLength={500} list="homepage-links" className={input} value={b.to} onChange={e => setBanner(i, { to: e.target.value })} /></label>
            <label>이미지 설명 (화면 낭독용)<input maxLength={300} className={input} value={b.alt} onChange={e => setBanner(i, { alt: e.target.value })} /></label>
          </div>
        </div>)}
        <datalist id="homepage-links">{LINKS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</datalist>
        <button type="button" className={button} disabled={site.banners.length >= 10} onClick={() => setSite({ ...site, banners: [...site.banners, { title: "", text: "", alt: "", to: "/products?cat=all", image_url: "", mobile_image_url: "" }] })}>배너 추가</button>
        {busy === "upload" && <p role="status" className="text-sm">이미지 업로드 중…</p>}
        {saveButton("banners")}
      </fieldset></form>

      <form onSubmit={e => void save(e, "company", "회사 정보")} className={card}><fieldset disabled={busy !== ""} className="space-y-4">
        <h2 className="text-lg font-bold">회사 정보·링크</h2>
        <div className="grid gap-3 text-sm md:grid-cols-2">{COMPANY_FIELDS.map(([key, label]) => <label key={key}>{label}
          <input className={input} type={key.endsWith("Url") ? "url" : "text"} required={key === "company" || key.endsWith("Url")} maxLength={key === "company" ? 100 : 300}
            value={site.company[key] ?? ""} onChange={e => setSite({ ...site, company: { ...site.company, [key]: e.target.value } })} /></label>)}</div>
        {saveButton("company")}
      </fieldset></form>

      <form onSubmit={e => void save(e, "features", "기능 소개")} className={card}><fieldset disabled={busy !== ""} className="space-y-4">
        <h2 className="text-lg font-bold">첫 화면 하단 기능 소개 <span className="text-sm font-normal text-gray-500">({site.features.length}/6)</span></h2>
        {site.features.map((f, i) => <div key={i} className="grid items-end gap-3 text-sm md:grid-cols-[1fr_1fr_3fr_auto]">
          <label>영문 제목<input required maxLength={100} className={input} value={f.title} onChange={e => setFeature(i, { title: e.target.value })} /></label>
          <label>한글 제목<input maxLength={300} className={input} value={f.ko} onChange={e => setFeature(i, { ko: e.target.value })} /></label>
          <label>설명<input maxLength={300} className={input} value={f.desc} onChange={e => setFeature(i, { desc: e.target.value })} /></label>
          <button type="button" className={`${button} text-red-600`} onClick={() => setSite({ ...site, features: site.features.filter((_, n) => n !== i) })}>삭제</button>
        </div>)}
        <button type="button" className={button} disabled={site.features.length >= 6} onClick={() => setSite({ ...site, features: [...site.features, { title: "", ko: "", desc: "" }] })}>소개 추가</button>
        {saveButton("features")}
      </fieldset></form>
    </>}
  </div>;
}
