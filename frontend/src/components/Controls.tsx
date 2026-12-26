"use client";

import { useState } from "react";

const chip = (on: boolean) =>
  `min-h-10 rounded-lg border px-3.5 py-2 text-sm font-bold transition-colors disabled:opacity-40 ${
    on ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:border-gray-400"}`;

type Option = readonly [value: string, label: string];

/** 하나만 고르는 버튼 묶음 */
export function ChipGroup({ label, options, value, onChange, children }: {
  label: string; options: readonly Option[]; value: string; onChange: (value: string) => void; children?: React.ReactNode;
}) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
    {options.map(([v, text]) => <button key={v} type="button" aria-pressed={value === v} className={chip(value === v)} onClick={() => onChange(v)}>{text}</button>)}
    {children}
  </div>;
}

/** 여러 개를 켜고 끄는 버튼 묶음 */
export function ToggleChips({ label, options, value, onChange }: {
  label: string; options: readonly Option[]; value: string[]; onChange: (value: string[]) => void;
}) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
    {options.map(([v, text]) => {
      const on = value.includes(v);
      return <button key={v} type="button" aria-pressed={on} className={chip(on)} onClick={() => onChange(on ? value.filter(x => x !== v) : [...value, v])}>{text}</button>;
    })}
  </div>;
}

export function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
    className="inline-flex min-h-10 items-center gap-2 text-sm font-bold disabled:opacity-50">
    <span className={`relative h-6 w-11 rounded-full transition-colors ${checked ? "bg-gray-900" : "bg-gray-300"}`}>
      <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${checked ? "translate-x-5" : ""}`} />
    </span>{label}
  </button>;
}

/** −/+ 버튼으로 조절하는 숫자. 큰 수는 가운데를 눌러 직접 입력할 수도 있다. */
export function Stepper({ label, value, onChange, min = 0, step = 1 }: {
  label: string; value: number; onChange: (value: number) => void; min?: number; step?: number;
}) {
  const button = "h-10 w-9 shrink-0 text-lg font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-30";
  return <div className="inline-flex w-full max-w-44 items-center overflow-hidden rounded-lg border border-gray-200 bg-white">
    <button type="button" aria-label={`${label} 줄이기`} className={button} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
    <input aria-label={label} inputMode="numeric" className="h-10 w-full min-w-0 text-center text-sm font-bold tabular-nums" value={value}
      onFocus={e => e.target.select()} onChange={e => onChange(Math.max(min, Number(e.target.value.replace(/\D/g, "").slice(0, 9)) || 0))} />
    <button type="button" aria-label={`${label} 늘리기`} className={button} onClick={() => onChange(value + step)}>+</button>
  </div>;
}

/** 사이즈 선택. 누르면 켜고 끄며, 누른 채 옆으로 끌면 지나간 사이즈가 한 번에 바뀐다. */
export function SizePicker({ sizes, value, onChange }: { sizes: string[]; value: string[]; onChange: (value: string[]) => void }) {
  const ordered = (set: Set<string>) => sizes.filter(s => set.has(s));

  function start(e: React.PointerEvent, first: string) {
    if (e.button !== 0) return;
    const id = e.pointerId;
    const next = new Set(value);
    const turnOn = !next.has(first);
    const paint = (size: string) => { if (turnOn) next.add(size); else next.delete(size); onChange(ordered(next)); };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const size = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-size]")?.dataset.size;
      if (size && sizes.includes(size) && next.has(size) !== turnOn) paint(size);
    };
    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (ev.type === "pointercancel") onChange(value); // 화면을 스크롤한 경우 원래대로
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    paint(first);
  }

  return <div>
    <div role="group" aria-label="사이즈 선택" className="flex touch-pan-y select-none flex-wrap gap-1.5">
      {sizes.map(size => {
        const on = value.includes(size);
        return <button key={size} type="button" data-size={size} aria-pressed={on} className={`${chip(on)} min-w-14 tabular-nums`}
          onPointerDown={e => start(e, size)}
          onClick={e => { if (e.detail === 0) onChange(ordered(new Set(on ? value.filter(s => s !== size) : [...value, size]))); }}>{size}</button>;
      })}
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-500">
      <button type="button" className="font-bold underline underline-offset-2" onClick={() => onChange([...sizes])}>모두 선택</button>
      <button type="button" className="font-bold underline underline-offset-2" onClick={() => onChange([])}>모두 해제</button>
      <span>누른 채 옆으로 끌면 여러 사이즈를 한 번에 바꿀 수 있습니다.</span>
    </div>
  </div>;
}

/** 이미지 파일을 끌어다 놓거나 눌러서 선택하는 영역 */
export function ImageDropzone({ label, hint, multiple = false, onFiles, children }: {
  label: string; hint?: string; multiple?: boolean; onFiles: (files: File[]) => void; children?: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const accept = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter(f => f.type.startsWith("image/"));
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
    else if (list?.length) alert("이미지 파일을 선택해주세요.");
  };
  return <label
    onDragOver={e => { e.preventDefault(); setOver(true); }}
    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
    onDrop={e => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files); }}
    className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center text-sm focus-within:border-gray-900 ${over ? "border-gray-900 bg-gray-100" : "border-gray-300 bg-gray-50 hover:border-gray-400"}`}>
    {children}
    <span className="font-bold">{label}</span>
    <span className="text-xs text-gray-500">{hint ?? "여기로 끌어다 놓거나 눌러서 선택하세요"}</span>
    <input type="file" aria-label={label} className="sr-only" accept="image/*" multiple={multiple} onChange={e => { accept(e.target.files); e.target.value = ""; }} />
  </label>;
}
