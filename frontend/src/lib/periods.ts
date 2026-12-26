import { kstDate } from "./api";

export const RANGES = [["7", "7일"], ["30", "30일"], ["12m", "12개월"]] as const;

/** 선택한 범위의 날짜(또는 월) 목록. 내역이 없는 날도 그래프에 0으로 표시하기 위해 쓴다. */
export function periods(range: string): string[] {
  if (range === "12m") {
    const [year, month] = kstDate().split("-").map(Number);
    return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 7));
  }
  const days = Number(range);
  return Array.from({ length: days }, (_, i) => kstDate(new Date(Date.now() - (days - 1 - i) * 86400000)));
}

export const periodLabel = (period: string) =>
  period.length === 7 ? period.slice(2).replace("-", ".") : `${Number(period.slice(5, 7))}/${Number(period.slice(8))}`;
