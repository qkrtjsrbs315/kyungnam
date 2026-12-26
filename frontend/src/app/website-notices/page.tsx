"use client";

import { useCallback, useEffect, useState } from "react";
import ReviewChanges from "@/components/HomepagePreview";
import { diffFields, onOff } from "@/lib/changes";
import { previewId } from "@/lib/homepagePreview";
import { websiteApi, WebsiteNotice, WEBSITE_API } from "@/lib/website";

const EMPTY = { title: "", content: "", is_pinned: false };
const input = "w-full border border-gray-300 rounded-lg p-2.5 bg-white";
const button = "border rounded-lg px-4 py-2 bg-white disabled:opacity-50";

export default function WebsiteNoticesPage() {
  const [notices, setNotices] = useState<WebsiteNotice[]>([]);
  const [form, setForm] = useState({ ...EMPTY });
  const [original, setOriginal] = useState({ ...EMPTY }); // 수정을 시작할 때의 내용
  const [editing, setEditing] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      // 공지 목록은 공개 API에서 읽는다 (로그인 없이도 홈페이지에 보이는 그대로).
      const res = await fetch(`${WEBSITE_API}/api/notices?limit=100`, { cache: "no-store" });
      if (!res.ok) throw new Error(`공지사항을 불러오지 못했습니다. (${res.status})`);
      setNotices(await res.json());
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function edit(n?: WebsiteNotice) {
    setEditing(n?.id ?? null);
    const start = n ? { title: n.title, content: n.content, is_pinned: n.is_pinned } : { ...EMPTY };
    setForm(start); setOriginal(start);
    setError(""); setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) { setError("제목을 입력해 주세요."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      await websiteApi(editing === null ? "/notices" : `/notices/${editing}`, {
        method: editing === null ? "POST" : "PUT", body: JSON.stringify(form),
      });
      setMessage(editing === null ? "공지사항을 등록했습니다." : "공지사항을 수정했습니다.");
      setEditing(null); setForm({ ...EMPTY }); setOriginal({ ...EMPTY }); await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(n: WebsiteNotice) {
    if (!confirm(`'${n.title}' 공지를 삭제할까요?\n삭제한 공지는 되돌릴 수 없습니다.`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await websiteApi(`/notices/${n.id}`, { method: "DELETE" });
      if (editing === n.id) { setEditing(null); setForm({ ...EMPTY }); setOriginal({ ...EMPTY }); }
      setNotices(all => all.filter(x => x.id !== n.id)); setMessage("공지사항을 삭제했습니다.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-extrabold">공지사항 관리</h1>
      <p className="text-sm text-gray-500 mt-1">홈페이지 공지사항을 작성·수정·삭제합니다. 저장하면 바로 홈페이지에 반영됩니다.</p></div>
    {error && <p role="alert" className="bg-red-50 text-red-700 p-3 rounded-lg">{error}</p>}
    {message && <p role="status" className="bg-green-50 text-green-800 p-3 rounded-lg">{message}</p>}

    <form onSubmit={save} className="bg-white border rounded-2xl p-5 space-y-4">
      <h2 className="font-bold text-lg">{editing === null ? "새 공지 작성" : `공지 수정 (#${editing})`}</h2>
      <fieldset disabled={busy} className="space-y-4">
        <label className="block">제목<input required maxLength={300} className={input} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
        <label className="block">내용<textarea rows={10} className={input} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_pinned} onChange={e => setForm({ ...form, is_pinned: e.target.checked })} /> 상단 고정 (공지 뱃지 표시)</label>
        <ReviewChanges draft={{ notice: { ...form, id: editing } }} onReset={() => setForm(original)}
          changes={diffFields(original, form, [{ key: "title", label: "제목" }, { key: "content", label: "내용" }, { key: "is_pinned", label: "상단 고정", text: onOff }])}
          pages={[{ label: "공지 내용", path: `/notice/${previewId(editing)}` }, { label: "공지 목록", path: "/notice" }]} />
        <div className="flex gap-2">
          <button type="submit" className="bg-gray-900 text-white rounded-lg px-5 py-2">{busy ? "저장 중…" : editing === null ? "등록" : "수정 저장"}</button>
          {editing !== null && <button type="button" className={button} onClick={() => edit()}>취소</button>}
        </div>
      </fieldset>
    </form>

    <div className="bg-white border rounded-2xl p-5">
      <div className="flex justify-between items-center mb-3"><h2 className="font-bold">등록된 공지 {notices.length}건</h2>
        <button className={button} onClick={() => void load()} disabled={loading || busy}>새로고침</button></div>
      {loading ? <p role="status">불러오는 중…</p> : notices.length === 0 ? <p className="py-5 text-gray-500">등록된 공지사항이 없습니다.</p> :
        <ul>{notices.map(n => <li key={n.id} className={`flex flex-wrap items-center gap-3 border-t py-3 ${editing === n.id ? "bg-amber-50" : ""}`}>
          {n.is_pinned && <span className="rounded bg-gray-900 px-2 py-0.5 text-xs font-bold text-white">고정</span>}
          <span className="min-w-0 flex-1 truncate font-medium">{n.title}</span>
          <span className="text-xs text-gray-500">{new Date(n.created_at).toLocaleDateString("ko-KR")}</span>
          <button className={button} onClick={() => edit(n)} disabled={busy}>수정</button>
          <button className="rounded-lg border border-red-200 px-4 py-2 text-red-600 disabled:opacity-50" onClick={() => void remove(n)} disabled={busy}>삭제</button>
        </li>)}</ul>}
    </div>
  </div>;
}
