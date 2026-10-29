import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // docker 이미지에는 실행에 필요한 파일만 담는다(Dockerfile 참고).
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["pg", "bcryptjs"],
}

export default nextConfig
