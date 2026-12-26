import { useEffect, useState } from "react";
import { api, GOODS_SIZES, OutboundRow, Product, productLabel } from "./api";

export const DAYS = 30;
export const brandOf = (p: Product) => p.brand?.name ?? "미지정";
export const stockOf = (p: Product) => p.variants.reduce((n, v) => n + v.stock, 0);
export const sizeOrder = (size: string) => (GOODS_SIZES.includes(size) ? 1000 + GOODS_SIZES.indexOf(size) : Number(size) || 9999);

/** 최근 30일 출고 수량: 제품 id → (사이즈 → 수량) */
export type Outgoing = Map<number, Map<string, number>>;
export type StockRow = { product: Product; name: string; stock: number; low: number; out: number; days: number | null; sizes: Map<string, number> };

export function useOutgoing(refresh?: unknown) {
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api<OutboundRow[]>(`/stats/outbound?period=daily&days=${DAYS}`).then((rows) => {
      if (cancelled) return;
      const next: Outgoing = new Map();
      for (const r of rows) {
        const sizes = next.get(r.product_id) ?? new Map<string, number>();
        next.set(r.product_id, sizes.set(r.size, (sizes.get(r.size) ?? 0) + r.qty));
      }
      setOutgoing(next); setError("");
    }).catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [refresh]);
  return { outgoing, error };
}

export function stockRow(product: Product, outgoing: Outgoing | null): StockRow {
  const sizes = outgoing?.get(product.id) ?? new Map<string, number>();
  const out = [...sizes.values()].reduce((a, b) => a + b, 0), stock = stockOf(product);
  return { product, name: productLabel(product), stock, out, sizes, low: product.variants.filter((v) => v.stock <= product.low_stock_threshold).length,
    days: out ? Math.floor(stock / (out / DAYS)) : null };
}
export const byName = (a: StockRow, b: StockRow) => a.name.localeCompare(b.name, "ko", { numeric: true });
export const byOut = (a: StockRow, b: StockRow) => b.out - a.out || byName(a, b);
export const daysText = (r: StockRow) => (r.stock === 0 ? "품절" : r.days === null ? "-" : r.days > 365 ? "1년 이상" : r.days < 1 ? "하루 미만" : `약 ${r.days}일분`);
/** 2주 안에 떨어질 것으로 보이면 강조한다. */
export const urgent = (r: StockRow) => r.stock === 0 || (r.days !== null && r.days <= 14);
