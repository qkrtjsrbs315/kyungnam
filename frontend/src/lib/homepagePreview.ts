import type { Product } from "./api";
import { HOMEPAGE, WEBSITE_API, websiteApi, WebsiteNotice, WebsiteProduct } from "./website";

/** 저장하기 전의 내용. id 가 null 이면 새로 등록하는 항목이다. */
export type Draft = {
  site?: object;
  product?: Omit<WebsiteProduct, "id"> & { id: number | null };
  /** 재고관리 제품. 저장하면 홈페이지 상품으로 동기화된다. photo 는 아직 올리지 않은 사진(data: 주소)이다. */
  inventory?: Pick<Product, "name" | "model" | "color" | "work_type" | "item_type" | "image_url" | "has_image"> & {
    id: number | null; brand: { name: string } | null; variants: { size: string }[] };
  photo?: string;
  order?: { kind: "sort" | "best"; ids: number[] };
  notice?: Pick<WebsiteNotice, "title" | "content" | "is_pinned"> & { id: number | null };
  catalog?: { id: number | null; title: string; image_url: string; file_url: string; sort_order: number };
};
type Row = { id: number; created_at: string };

/** 미리보기 화면에서 새 항목은 0번으로 표시한다. */
export const previewId = (id: number | null) => id ?? 0;

export function previewUrl(path: string, focus?: string) {
  const url = new URL(path, HOMEPAGE);
  url.searchParams.set("preview", window.location.origin);
  if (focus) url.searchParams.set("focus", focus);
  return url.href;
}

async function published<T>(path: string): Promise<T> {
  const response = await fetch(`${WEBSITE_API}${path}`, { cache: "no-store", signal: AbortSignal.timeout(35000) });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(typeof data.detail === "string" ? data.detail : `홈페이지 내용을 불러오지 못했습니다. (${response.status})`);
  }
  return response.json();
}

function merge<T extends Row>(rows: T[], draft: { id: number | null }): T[] {
  if (draft.id === null) return [...rows, { created_at: new Date().toISOString(), ...draft, id: 0 } as unknown as T];
  return rows.map(row => (row.id === draft.id ? { ...row, ...draft } as T : row));
}
const newest = (a: Row, b: Row) => Date.parse(b.created_at) - Date.parse(a.created_at);

const PHOTO = "preview:photo"; // 서버에는 사진 대신 이 표시를 보내고, 받은 결과에서 바꿔 넣는다.

/** 미리보기 화면이 요청한 홈페이지 데이터에 저장 전 내용을 적용해 돌려준다. */
export async function answerPreview(path: string, draft: Draft): Promise<unknown> {
  const { pathname, searchParams } = new URL(path, "http://preview");
  const [, resource, id] = pathname.match(/^\/api\/(site|notices|catalogs|product-groups)(?:\/(\d+))?$/) ?? [];
  if (!resource) throw new Error("미리보기에서 지원하지 않는 요청입니다.");

  if (resource === "site") return { ...await published<object>(path), ...draft.site };
  if (resource === "product-groups" && (draft.product || draft.order || draft.inventory)) {
    const inventory = draft.inventory && (draft.photo ? { ...draft.inventory, has_image: false, image_url: PHOTO } : draft.inventory);
    const result = await websiteApi("/preview/product-groups", { method: "POST", body: JSON.stringify({
      product: draft.product, order: draft.order, inventory, ...Object.fromEntries(searchParams), ...(id ? { product_id: Number(id) } : {}) }) });
    return draft.photo ? JSON.parse(JSON.stringify(result).replaceAll(JSON.stringify(PHOTO), () => JSON.stringify(draft.photo))) : result;
  }
  if (resource === "notices" && draft.notice) {
    if (id) return Number(id) === previewId(draft.notice.id)
      ? merge(draft.notice.id === null ? [] : [await published<WebsiteNotice>(path)], draft.notice)[0] : published(path);
    return merge(await published<WebsiteNotice[]>(path), draft.notice)
      .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || newest(a, b));
  }
  if (resource === "catalogs" && draft.catalog && !id) {
    return merge(await published<(Row & { sort_order: number })[]>(path), draft.catalog)
      .sort((a, b) => a.sort_order - b.sort_order || newest(a, b));
  }
  return published(path);
}
