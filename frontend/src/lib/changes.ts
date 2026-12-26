import { WEBSITE_CATEGORIES, WEBSITE_SUBCATEGORIES } from "./website";

/** 저장된 내용과 편집 중인 내용의 차이 한 건 */
export type Change = { label: string; before: string; after: string; images?: { before: string[]; after: string[] } };
type Field<T> = { key: keyof T; label: string; text?: (value: never) => string; image?: boolean };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const list = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).filter(Boolean).map(String);

export function diffFields<T extends object>(before: T, after: T, fields: Field<T>[], prefix = ""): Change[] {
  return fields.filter(f => !same(before[f.key], after[f.key])).map(f => {
    const a = before[f.key], b = after[f.key];
    if (f.image) {
      const images = { before: list(a), after: list(b) };
      const count = (n: number) => (n ? `${n}장` : "없음");
      return { label: prefix + f.label, before: count(images.before.length), after: count(images.after.length), images };
    }
    const text = f.text ? f.text as (value: unknown) => string : (value: unknown) => String(value ?? "");
    return { label: prefix + f.label, before: text(a) || "없음", after: text(b) || "없음" };
  });
}

/** 번호가 없는 목록(배너·기능 소개)의 추가·삭제·수정·순서 변경을 찾는다. */
export function diffItems<T extends { title: string }>(before: T[], after: T[], fields: Field<T>[], name: string): Change[] {
  const left = new Set(before.keys());
  const match = new Map<number, number>(); // 편집 후 위치 → 저장된 위치
  const pair = (i: number, j: number) => { match.set(i, j); left.delete(j); };
  after.forEach((item, i) => { const j = [...left].find(n => same(before[n], item)); if (j !== undefined) pair(i, j); });
  after.forEach((item, i) => {
    if (match.has(i)) return;
    // 내용이 가장 많이 겹치는 항목을 같은 항목으로 본다. 겹침이 같으면 같은 위치를 고른다.
    const score = (j: number) => fields.filter(f => list(item[f.key]).length > 0 && same(before[j][f.key], item[f.key])).length * 2 + (i === j ? 1 : 0);
    const j = [...left].sort((a, b) => score(b) - score(a))[0];
    if (j !== undefined && score(j) >= 2 && (score(j) >= fields.length || before[j].title === item.title)) pair(i, j);
  });
  const title = (item: T) => item.title || "제목 없음";
  const changes: Change[] = [...left].map(j => ({ label: `${j + 1}번 ${name} 삭제`, before: title(before[j]), after: "삭제" }));
  after.forEach((item, i) => {
    const j = match.get(i);
    if (j === undefined) changes.push({ label: `${i + 1}번 ${name} 추가`, before: "없음", after: title(item) });
    else changes.push(...diffFields(before[j], item, fields, `${i + 1}번 ${name} · `));
  });
  const order = after.map((_, i) => match.get(i)).filter(j => j !== undefined);
  if (order.some((j, n) => n > 0 && j < order[n - 1])) {
    changes.push({ label: `${name} 순서`, before: before.map(title).join(" → "), after: after.map(title).join(" → ") });
  }
  return changes;
}

export const onOff = (value: boolean) => (value ? "켜짐" : "꺼짐");
export const won = (value: number) => `${value.toLocaleString()}원`;
export const categoryNames = (value: string[]) => value.map(v => WEBSITE_CATEGORIES[v] ?? v).join(", ");
export const subcategoryName = (value: string) => WEBSITE_SUBCATEGORIES[value] ?? value;
