"use client";

import { useState } from "react";

const COLLAPSED = 8;

/** 이름이 긴 항목을 비교하는 가로 막대그래프 (많은 순). onSelect 를 주면 막대를 눌러 고를 수 있다. */
export function BarList({ label, items, color, selected, onSelect, full = false, format = (value) => `${value.toLocaleString()}개` }: {
  label: string; items: { id: number; name: string; note?: string; value: number; low?: boolean }[]; color: string;
  selected?: number | null; onSelect?: (id: number) => void;
  /** 스크롤되는 칸에 넣을 때: 접지 않고, 0인 항목도 넘겨준 순서 그대로 모두 보여준다. */
  full?: boolean; format?: (value: number) => string;
}) {
  const [all, setAll] = useState(false);
  const sorted = full ? items : items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const max = Math.max(1, ...sorted.map((i) => i.value));
  if (!sorted.length) return <p className="text-sm text-gray-500">표시할 내역이 없습니다.</p>;
  return <div>
    <ul aria-label={label} className="space-y-1">
      {(all || full ? sorted : sorted.slice(0, COLLAPSED)).map((item) => {
        const body = <>
          <span className="flex justify-between gap-3 text-xs">
            <span className="truncate"><b>{item.name}</b>{item.note && <span className="ml-1.5 text-gray-500">{item.note}</span>}</span>
            <b className="shrink-0 tabular-nums">{item.low && <span className="mr-1 text-red-600">⚠</span>}{format(item.value)}</b>
          </span>
          <span className="mt-1 block h-3 rounded-r-[4px] transition-opacity group-hover:opacity-80" style={{ width: item.value > 0 ? `${Math.max(1, (item.value / max) * 100)}%` : 2, background: color }} />
        </>;
        const cls = `group block w-full rounded-lg px-2 py-1.5 text-left ${selected === item.id ? "bg-gray-100 ring-1 ring-inset ring-gray-900" : ""}`;
        const title = `${item.name} ${item.note ?? ""} ${format(item.value)}${item.low ? " (부족 사이즈 있음)" : ""}`;
        return <li key={item.id}>{onSelect
          ? <button type="button" title={title} aria-pressed={selected === item.id} className={`${cls} hover:bg-gray-50`} onClick={() => onSelect(item.id)}>{body}</button>
          : <div title={title} className={cls}>{body}</div>}</li>;
      })}
    </ul>
    {!full && sorted.length > COLLAPSED && <button type="button" className="mt-2 px-2 text-xs font-bold underline underline-offset-2" onClick={() => setAll(!all)}>{all ? "접기" : `나머지 ${sorted.length - COLLAPSED}종 더 보기`}</button>}
  </div>;
}

/** 사이즈별 세로 막대그래프. low 인 막대는 부족재고로 표시한다. */
export function SizeColumns({ label, items, color, selected, onSelect, scaleMax }: {
  label: string; items: { id: string; size: string; value: number; low?: boolean }[]; color: string;
  selected?: string; onSelect?: (id: string) => void;
  /** 여러 그래프를 나란히 비교할 때의 공통 최댓값. 범례는 바깥에서 한 번만 보여준다. */
  scaleMax?: number;
}) {
  const max = scaleMax ?? Math.max(1, ...items.map((i) => i.value));
  const hasLow = scaleMax === undefined && items.some((i) => i.low);
  return <div>
    {hasLow && <div className="mb-2 flex gap-4 text-xs text-gray-600">
      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />충분</span>
      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px] bg-[#d03b3b]" />⚠ 부족 기준 이하</span></div>}
    <div className="overflow-x-auto pb-1">
      <ul aria-label={label} className="flex" style={{ minWidth: items.length * 34 }}>
        {items.map((item) => {
          const title = `${item.size} ${item.value.toLocaleString()}개${item.low ? " (부족)" : ""}`;
          const body = <>
            <span className="flex h-36 w-full flex-col items-center justify-end border-b border-[#c3c2b7]">
              <span className="text-[11px] font-bold tabular-nums">{item.low && <span aria-hidden="true">⚠</span>}{item.value.toLocaleString()}</span>
              <span className="w-full max-w-6 rounded-t-[4px] transition-opacity group-hover:opacity-80"
                style={{ height: item.value > 0 ? Math.max(2, (item.value / max) * 116) : 0, background: item.low ? "#d03b3b" : color }} />
            </span>
            <span className="py-1 text-[11px] tabular-nums text-gray-600">{item.size}</span>
          </>;
          const cls = `group flex w-full flex-col items-center rounded-lg px-1 ${selected === item.id ? "bg-gray-100 ring-1 ring-inset ring-gray-900" : ""}`;
          return <li key={item.id} className="min-w-0 max-w-14 flex-1">{onSelect
            ? <button type="button" title={title} aria-label={title} aria-pressed={selected === item.id} className={`${cls} hover:bg-gray-50`} onClick={() => onSelect(item.id)}>{body}</button>
            : <div title={title} className={cls}>{body}</div>}</li>;
        })}
      </ul>
    </div>
  </div>;
}
