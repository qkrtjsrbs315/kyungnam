"use client";

import { useEffect, useState } from "react";

const MINE = process.env.NEXT_PUBLIC_BUILD_ID;

/** 화면을 열어 둔 사이 새 버전이 배포되면 새로고침하라고 알려준다. */
export default function UpdateNotice() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!MINE || MINE === "local") return;
    let last = 0;
    const check = async () => {
      if (document.hidden || Date.now() - last < 60_000) return;
      last = Date.now();
      try {
        const res = await fetch("/version", { cache: "no-store" });
        const { build } = await res.json();
        if (build && build !== MINE) setStale(true);
      } catch { /* 연결이 끊긴 동안은 다음 확인 때 다시 본다 */ }
    };
    const timer = window.setInterval(check, 5 * 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    void check();
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, []);
  if (!stale) return null;
  return <div role="alert" className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-900 px-4 py-3 text-sm text-white shadow-lg">
    <span>새 버전이 올라왔습니다. 작성 중인 내용을 저장한 뒤 새로고침해주세요.</span>
    <button type="button" className="min-h-10 rounded-lg bg-white px-4 font-bold text-gray-900" onClick={() => window.location.reload()}>새로고침</button>
  </div>;
}
