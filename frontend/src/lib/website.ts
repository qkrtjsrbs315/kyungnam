import { getToken } from "./auth";

export const WEBSITE_API = process.env.NEXT_PUBLIC_WEBSITE_API_URL ?? "https://kyungnam-order-api.vercel.app";
export const HOMEPAGE = process.env.NEXT_PUBLIC_HOMEPAGE_URL ?? "https://kyungnam-order.vercel.app";
export type WebsiteProduct = {
  id: number; name: string; inventory_product_id: number | null;
  description: string; price: number; categories: string[]; subcategory: string;
  image_url: string; image_urls: string[]; store_url: string;
  detail_image_urls: string[];
  /** 홈페이지에 표시할 사이즈. 비어 있으면 등록된 사이즈 전체를 표시합니다. */
  display_sizes: string[];
  /** 재고관리에 등록된 사이즈 (서버가 계산, 읽기 전용) */
  available_sizes?: string[];
  best_rank: number | null;
  /** 홈페이지 정렬용: 판매인기순·리뷰많은순 (스마트스토어 기준 숫자 입력) */
  sales_count: number; review_count: number;
  is_active: boolean; is_best: boolean; is_new: boolean; sort_order: number;
};
export type WebsiteNotice = {
  id: number; title: string; content: string; is_pinned: boolean; created_at: string; updated_at: string;
};
export type WebsiteInquiry = {
  id: number; category: string; name: string; phone: string; email: string;
  title: string; content: string; status: string; admin_memo: string; created_at: string;
};
export const INQUIRY_STATES: Record<string, string> = { pending: "접수", answered: "답변 완료", closed: "종료" };
export const INQUIRY_CATEGORIES: Record<string, string> = {
  product: "제품 문의", size: "사이즈 문의", order: "주문·배송 문의", as: "교환·반품·AS", etc: "기타",
};
export type WebsiteOrder = {
  id: number; company_name: string; contact_name: string; phone: string;
  email: string; business_number: string; address: string; memo: string;
  status: string; created_at: string;
  items: { id: number; product_id: number | null; product_name: string; option: string; quantity: number }[];
};
export const ORDER_STATES: Record<string, string> = {
  pending: "접수", confirmed: "확인", shipped: "출고", done: "완료", canceled: "취소",
};
export const WEBSITE_CATEGORIES: Record<string, string> = { dial: "다이얼", lace: "끈", velcro: "벨크로", inch4: "4인치", inch5: "5인치", inch6: "6인치" };
export const WEBSITE_SUBCATEGORIES: Record<string, string> = { nonslip: "난슬립", rubber: "러버", waterproof: "방수", insulated: "절연" };

export async function websiteApi<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${getToken() ?? ""}`);
  if (!(init?.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(`${WEBSITE_API}/api/admin${path}`, { ...init, headers, cache: "no-store",
      signal: init?.signal ?? AbortSignal.timeout(path === "/products/sync-inventory" ? 65000 : 35000) });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("서버 응답이 지연되고 있습니다. 잠시 후 다시 시도해주세요.");
    }
    throw new Error("홈페이지 서버에 연결하지 못했습니다. 네트워크 연결을 확인하고 다시 시도해주세요.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error("로그인이 만료되었습니다. 재고관리 사이트에 다시 로그인해주세요.");
    throw new Error(typeof data.detail === "string" ? data.detail : `요청 실패 (${response.status})`);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function websiteImage(url: string) {
  return url.startsWith("/api/images/") ? `${WEBSITE_API}${url}` : url;
}

/** 홈페이지에 포함된 기본 이미지(/banners/...)는 홈페이지 주소에서 불러온다. */
export function homepageImage(url: string) {
  return url.startsWith("/") && !url.startsWith("/api/") ? `${HOMEPAGE}${url}` : websiteImage(url);
}

export function syncWebsiteProducts() {
  return websiteApi<{ created: number; updated: number; hidden: number; total: number }>(
    "/products/sync-inventory", { method: "POST" });
}
