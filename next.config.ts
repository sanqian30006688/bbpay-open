import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // alipay-sdk 依赖 Node 内置模块（crypto 等），只在服务端使用
  serverExternalPackages: ["alipay-sdk"],
};

export default nextConfig;
