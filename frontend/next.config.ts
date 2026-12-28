import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  // 배포마다 바뀌는 값. 열려 있는 화면이 새 버전이 올라왔는지 알아내는 데 쓴다.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "local" },
};

export default nextConfig;
