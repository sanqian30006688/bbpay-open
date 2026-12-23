import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Sora } from "next/font/google";
import "./globals.css";
import "./site.css";

// 字体在构建时下载、从网站自己的域名提供：国内打不开 Google Fonts，
// 以前的 <link> 会卡住首屏渲染。中文用系统字体（苹方 / 鸿蒙 / 微软雅黑），不再下载 Noto Sans SC。
const sora = Sora({ subsets: ["latin"], variable: "--font-sora", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "BBpay · 网站接入支付宝收款：订单码、手机网站、电脑网站支付",
  description: "BBpay 基于支付宝开放平台，帮独立站和开发者接入支付宝收款：订单码扫码、手机网站支付（H5）、电脑网站支付，兼容易支付（new-api、sub2api）。钱直接进你自己的支付宝账户。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#05070F",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className={`${sora.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
