"use client";

import { useEffect, useRef, useState } from "react";
import { ChipGroup } from "@/components/Controls";
import type { Change } from "@/lib/changes";
import { answerPreview, Draft, previewUrl } from "@/lib/homepagePreview";
import { HOMEPAGE, homepageImage } from "@/lib/website";

export type PreviewPage = { label: string; path: string; focus?: "features" | "footer" };
const button = "min-h-10 rounded-lg border bg-white px-4 py-2 text-sm font-bold disabled:opacity-50";
const primary = "min-h-10 rounded-lg bg-gray-900 px-5 py-2 text-sm font-bold text-white disabled:opacity-50";

export function ChangeList({ changes }: { changes: Change[] }) {
  if (!changes.length) return <p className="text-sm text-gray-500">바뀐 내용이 없습니다.</p>;
  const side = (change: Change, key: "before" | "after") => <div className={`min-w-0 rounded-lg p-2 ${key === "before" ? "bg-red-50" : "bg-green-50"}`}>
    <p className={`text-xs font-bold ${key === "before" ? "text-red-800" : "text-green-800"}`}>{key === "before" ? "지금" : "변경 후"}</p>
    <p className="max-h-32 overflow-y-auto whitespace-pre-line break-words">{change[key]}</p>
    {change.images && <div className="mt-1 flex flex-wrap gap-1">{change.images[key].map((url, i) =>
      <img key={i} src={homepageImage(url)} alt={`${change.label} ${key === "before" ? "지금" : "변경 후"} ${i + 1}`} loading="lazy" className="h-12 w-14 rounded border bg-white object-contain" />)}</div>}
  </div>;
  return <ul aria-label="변경사항 목록" className="space-y-3 text-sm">{changes.map((change, i) => <li key={i}>
    <p className="mb-1 font-bold">{change.label}</p>
    <div className="grid grid-cols-2 gap-1.5">{side(change, "before")}{side(change, "after")}</div>
  </li>)}</ul>;
}

/** 실제 홈페이지를 띄우고, 홈페이지가 요청하는 데이터에 저장 전 내용을 넣어 준다. */
function Frame({ page, draft, width }: { page: PreviewPage; draft: Draft; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const receive = async (event: MessageEvent) => {
      const target = frame.current?.contentWindow;
      if (!target || event.source !== target || event.origin !== new URL(HOMEPAGE).origin) return;
      if (event.data?.type !== "homepage-preview:request") return;
      setConnected(true); setError("");
      const reply = { type: "homepage-preview:response", id: event.data.id };
      try { target.postMessage({ ...reply, data: await answerPreview(String(event.data.path), draft) }, event.origin); }
      catch (e) {
        setError((e as Error).message);
        target.postMessage({ ...reply, error: (e as Error).message }, event.origin);
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [draft]);
  useEffect(() => {
    if (connected) return;
    const timer = window.setTimeout(() => setError("홈페이지 미리보기에 연결하지 못했습니다. 창을 닫고 다시 열어주세요."), 20000);
    return () => window.clearTimeout(timer);
  }, [connected]);

  const scale = size.width ? Math.min(1, size.width / width) : 1;
  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div ref={box} className="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-gray-200">
      {size.width > 0 && <iframe ref={frame} title="홈페이지 미리보기" src={previewUrl(page.path, page.focus)} className="absolute top-0 origin-top-left bg-white"
        style={{ width, height: size.height / scale, left: Math.max(0, (size.width - width * scale) / 2), transform: `scale(${scale})` }} />}
      {/* 연결되기 전에는 저장 전 내용이 적용되지 않은 화면일 수 있어 가려 둔다. */}
      {!connected && <p role="status" className="absolute inset-0 flex items-center justify-center bg-gray-100 text-sm">{error ? "미리보기를 표시할 수 없습니다." : "미리보기를 불러오는 중…"}</p>}
    </div>
  </div>;
}

function PreviewDialog({ changes, draft, pages, note, onClose, onSave }: {
  changes: Change[]; draft: Draft; pages: PreviewPage[]; note?: string; onClose: () => void; onSave: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [device, setDevice] = useState(() => (window.innerWidth < 768 ? "mobile" : "pc"));
  const [view, setView] = useState("after");
  const [page, setPage] = useState(pages[0].path);
  const [showList, setShowList] = useState(false); // 휴대폰에서 변경사항 펼치기
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  const current = pages.find(p => p.path === page) ?? pages[0];
  const missing = view === "before" && /\/0$/.test(current.path);

  return <dialog ref={dialog} aria-label="홈페이지 미리보기" onCancel={e => { e.preventDefault(); onClose(); }}
    onKeyDown={e => e.stopPropagation() /* Esc 가 뒤에 있는 편집 창까지 닫지 않게 한다. */}
    className="m-auto h-[96dvh] max-h-none w-[98vw] max-w-none rounded-2xl p-3 backdrop:bg-black/50 md:p-4">
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">홈페이지 미리보기 <span className="text-xs font-normal text-gray-500">아직 저장되지 않았습니다</span></h2>
        <div className="flex gap-2"><button type="button" className={button} onClick={onClose}>닫고 계속 수정</button>
          <button type="button" className={primary} disabled={!changes.length} onClick={onSave}>홈페이지에 저장</button></div>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <ChipGroup label="비교" options={[["before", "지금 홈페이지"], ["after", "변경 후"]]} value={view} onChange={setView} />
        <ChipGroup label="화면 크기" options={[["pc", "PC"], ["mobile", "휴대폰"]]} value={device} onChange={setDevice} />
        {pages.length > 1 && <ChipGroup label="볼 화면" options={pages.map(p => [p.path, p.label] as const)} value={page} onChange={setPage} />}
        <button type="button" aria-expanded={showList} className={`${button} md:hidden`} onClick={() => setShowList(v => !v)}>변경사항 {changes.length}개</button>
      </div>
      {note && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{note}</p>}
      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
        <aside className={`${showList ? "max-h-[35dvh]" : "hidden"} shrink-0 overflow-y-auto rounded-lg border p-3 md:block md:max-h-none md:w-72`}>
          <h3 className="mb-2 font-bold">변경사항 {changes.length}개</h3><ChangeList changes={changes} /></aside>
        {missing ? <p className="flex flex-1 items-center justify-center rounded-lg border bg-gray-100 text-sm">아직 홈페이지에 없는 내용입니다.</p>
          : <Frame key={`${view}|${current.path}`} page={current} draft={view === "after" ? draft : NO_DRAFT} width={device === "pc" ? 1280 : 390} />}
      </div>
    </div>
  </dialog>;
}
const NO_DRAFT: Draft = {};

/** 저장 버튼 옆에 두는 변경사항 표시 + 미리보기. onSave 가 없으면 감싸고 있는 폼을 저장한다. */
export default function ReviewChanges({ changes, draft, pages, note, onReset, onSave }: {
  changes: Change[]; draft: Draft; pages: PreviewPage[]; note?: string; onReset: () => void; onSave?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  function save() {
    setOpen(false);
    // 창이 닫힌 뒤에 저장해야 빠진 필수 입력칸으로 이동할 수 있다.
    window.setTimeout(() => (onSave ? onSave() : root.current?.closest("form")?.requestSubmit()));
  }
  return <div ref={root} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
    <div className="flex flex-wrap items-center gap-2">
      <p role="status" className={`mr-auto text-sm font-bold ${changes.length ? "text-amber-700" : "text-gray-500"}`}>{changes.length ? `저장하지 않은 변경사항 ${changes.length}개` : "변경사항 없음"}</p>
      {changes.length > 0 && <button type="button" className={button} onClick={() => { if (confirm("저장하지 않은 변경사항을 모두 되돌릴까요?")) onReset(); }}>되돌리기</button>}
      {pages.length > 0 && <button type="button" className={`${button} border-gray-900`} onClick={() => setOpen(true)}>홈페이지 미리보기</button>}
    </div>
    {changes.length > 0 && <details><summary className="cursor-pointer text-sm">무엇이 바뀌는지 보기</summary><div className="mt-3 max-h-96 overflow-y-auto"><ChangeList changes={changes} /></div></details>}
    {open && <PreviewDialog changes={changes} draft={draft} pages={pages} note={note} onClose={() => setOpen(false)} onSave={save} />}
  </div>;
}
