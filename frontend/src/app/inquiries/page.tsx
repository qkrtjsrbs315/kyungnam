"use client";

import { useCallback, useEffect, useState } from "react";
import { INQUIRY_CATEGORIES, INQUIRY_STATES, websiteApi, WebsiteInquiry } from "@/lib/website";

const button = "border rounded-lg px-4 py-2 bg-white disabled:opacity-50";

export default function InquiriesPage() {
  const [items, setItems] = useState<WebsiteInquiry[]>([]);
  const [memos, setMemos] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await websiteApi<WebsiteInquiry[]>("/inquiries");
      setItems(data); setMemos(Object.fromEntries(data.map(i => [i.id, i.admin_memo])));
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function update(item: WebsiteInquiry, body: { status?: string; admin_memo?: string }) {
    setBusy(item.id); setError("");
    try {
      const updated = await websiteApi<WebsiteInquiry>(`/inquiries/${item.id}`, { method: "PATCH", body: JSON.stringify(body) });
      setItems(all => all.map(i => i.id === updated.id ? updated : i));
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }
  async function remove(item: WebsiteInquiry) {
    if (!confirm(`문의 #${item.id} (${item.name})를 삭제할까요?\n삭제한 문의는 되돌릴 수 없습니다.`)) return;
    setBusy(item.id); setError("");
    try { await websiteApi(`/inquiries/${item.id}`, { method: "DELETE" }); setItems(all => all.filter(i => i.id !== item.id)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }

  const pending = items.filter(i => i.status === "pending").length;
  const shown = items.filter(i => !filter || i.status === filter);
  return <div className="space-y-5">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h1 className="text-2xl font-extrabold">고객 문의</h1>
        <p className="text-sm text-gray-500 mt-1">홈페이지 고객센터에서 접수된 문의입니다. 답변은 전화·이메일로 하고, 처리 상태와 메모를 남겨 주세요.{pending > 0 && <b className="ml-2 text-red-600">미처리 {pending}건</b>}</p></div>
      <button className={button} onClick={() => void load()} disabled={loading || busy !== null}>새로고침</button>
    </div>
    {error && <p role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg">{error}</p>}
    <div className="flex flex-wrap gap-2">{Object.entries({ "": "전체", ...INQUIRY_STATES }).map(([k, v]) =>
      <button key={k} className={`border rounded-lg px-4 py-2 ${filter === k ? "bg-gray-900 text-white" : "bg-white"}`} onClick={() => setFilter(k)}>{v}</button>)}</div>
    {loading ? <p role="status">불러오는 중…</p> : shown.map(i => <details key={i.id} className="border rounded-2xl bg-white p-5">
      <summary className="cursor-pointer">
        <span className={`mr-2 rounded px-2 py-0.5 text-xs font-bold ${i.status === "pending" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-600"}`}>{INQUIRY_STATES[i.status] ?? i.status}</span>
        <span className="font-bold">#{i.id} · [{INQUIRY_CATEGORIES[i.category] ?? i.category}] {i.title}</span>
        <span className="ml-2 text-sm text-gray-500">{i.name} · {new Date(i.created_at).toLocaleString("ko-KR")}</span>
      </summary>
      <div className="mt-4 space-y-3">
        <p>연락처: <a className="underline" href={`tel:${i.phone}`}>{i.phone}</a> / 이메일: {i.email ? <a className="underline" href={`mailto:${i.email}`}>{i.email}</a> : "—"}</p>
        <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-4">{i.content}</p>
        <label className="block text-sm font-bold">처리 메모 (내부용, 홈페이지에 보이지 않음)
          <textarea rows={3} className="mt-1 w-full border border-gray-300 rounded-lg p-2.5 font-normal" value={memos[i.id] ?? ""}
            onChange={e => setMemos(m => ({ ...m, [i.id]: e.target.value }))} /></label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex gap-2 items-center">처리 상태
              <select className="border rounded-lg p-2" value={i.status} disabled={busy !== null} onChange={e => void update(i, { status: e.target.value })}>
                {Object.entries(INQUIRY_STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <button className={button} disabled={busy !== null || (memos[i.id] ?? "") === i.admin_memo} onClick={() => void update(i, { admin_memo: memos[i.id] ?? "" })}>{busy === i.id ? "저장 중…" : "메모 저장"}</button>
          </div>
          <button type="button" className="rounded-lg border border-red-200 px-4 py-2 text-sm font-bold text-red-600 disabled:opacity-50" disabled={busy !== null} onClick={() => void remove(i)}>삭제</button>
        </div>
      </div>
    </details>)}
    {!loading && !shown.length && <p className="p-8 bg-white border rounded-2xl">해당 상태의 고객 문의가 없습니다.</p>}
  </div>;
}
