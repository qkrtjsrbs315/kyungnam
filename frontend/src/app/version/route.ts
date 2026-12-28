/** 지금 배포된 버전. 열려 있던 화면이 자기 버전과 비교해 새로고침 안내를 띄운다. */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ build: process.env.NEXT_PUBLIC_BUILD_ID }, { headers: { "Cache-Control": "no-store" } });
}
