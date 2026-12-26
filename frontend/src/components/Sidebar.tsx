"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import PushButton from "./PushButton";
import AccountBox from "./AccountBox";

const NAV = [
  { href: "/", label: "대시보드" },
  { href: "/products", label: "제품·재고" },
  { href: "/website-products", label: "홈페이지 상품" },
  { href: "/certificates", label: "인증서 보관함" },
  { href: "/website-catalogs", label: "카탈로그" },
  { href: "/website-settings", label: "배너·회사정보" },
  { href: "/orders", label: "발주 문의" },
  { href: "/inquiries", label: "고객 문의" },
  { href: "/website-notices", label: "공지사항" },
  { href: "/movements", label: "입고·출고" },
  { href: "/history", label: "입출고 내역" },
  { href: "/clients", label: "거래처" },
  { href: "/sales", label: "매출 현황" },
  { href: "/stats", label: "출고 통계" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false); // 좁은 화면에서만 사용하는 펼침 메뉴
  const current = NAV.find((item) => item.href === pathname);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <aside className="bg-gray-900 text-white px-4 py-3 md:p-6 md:min-h-screen sticky top-0 z-10">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2 px-2 md:mb-1">
          <span className="shrink-0 font-extrabold text-xl">경남산업</span>
          {current && <span className="truncate text-sm text-slate-300 md:hidden">{current.label}</span>}
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="main-menu"
          onClick={() => setOpen((o) => !o)}
          className="min-h-11 shrink-0 rounded-lg border border-gray-700 px-4 text-sm font-bold md:hidden"
        >
          {open ? "✕ 닫기" : "☰ 메뉴"}
        </button>
      </div>
      <div className="text-xs text-gray-400 px-2 mb-6 hidden md:block">재고관리 시스템</div>
      <div
        id="main-menu"
        className={`${open ? "block" : "hidden"} mt-3 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain pb-2 md:mt-0 md:block md:max-h-none md:overflow-visible md:pb-0`}
      >
        <nav aria-label="주 메뉴" className="grid grid-cols-2 gap-1 md:flex md:flex-col">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`whitespace-nowrap rounded-lg px-3.5 py-2.5 text-[15px] transition-colors ${
                  active ? "bg-gray-800 text-white font-bold" : "text-slate-300 hover:bg-gray-800 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <PushButton />
        <AccountBox />
      </div>
    </aside>
  );
}
