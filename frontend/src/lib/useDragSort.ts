import { useId, useState } from "react";

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** 손잡이를 끌어 순서를 바꾼다. 마우스·터치 모두 동작하고, 키보드는 손잡이에서 방향키를 사용한다.
 *  끄는 동안에는 놓일 위치만 표시하고, 놓았을 때 한 번 onMove 를 호출한다. */
export function useDragSort(length: number, onMove: (from: number, to: number) => void) {
  const group = useId();
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);

  function start(e: React.PointerEvent, from: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    const id = e.pointerId;
    let over = from;
    let y = e.clientY;
    let frame = 0;
    // 화면 위아래 끝으로 끌면 자동으로 스크롤한다.
    const scroll = () => {
      if (y < 110) window.scrollBy(0, -12);
      else if (y > window.innerHeight - 70) window.scrollBy(0, 12);
      frame = requestAnimationFrame(scroll);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      y = ev.clientY;
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-sort-group]");
      if (el?.dataset.sortGroup === group) { over = Number(el.dataset.sortIndex); setDrag({ from, over }); }
    };
    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      setDrag(null);
      if (ev.type === "pointerup" && over !== from) onMove(from, over);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    setDrag({ from, over });
    frame = requestAnimationFrame(scroll);
  }

  return {
    itemProps: (index: number) => ({ "data-sort-group": group, "data-sort-index": index }),
    itemClass: (index: number) =>
      drag?.from === index ? "opacity-40" : drag?.over === index ? "ring-2 ring-gray-900" : "",
    handleProps: (index: number, label: string) => ({
      type: "button" as const,
      "aria-label": `${label} 순서 이동 (끌거나 방향키 사용)`,
      title: "끌어서 순서 변경",
      style: { touchAction: "none" as const },
      onPointerDown: (e: React.PointerEvent) => start(e, index),
      onKeyDown: (e: React.KeyboardEvent) => {
        const step = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
        if (!step) return;
        e.preventDefault();
        if (index + step >= 0 && index + step < length) onMove(index, index + step);
      },
    }),
  };
}
