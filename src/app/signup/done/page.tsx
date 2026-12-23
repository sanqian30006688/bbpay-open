import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { Finish } from "./Finish";

export const metadata: Metadata = { title: "开通中 · BBpay", robots: { index: false } };

/** 支付宝付完跳回这里：确认付款 → 自动登录 → 显示送的 API Key。 */
export default function SignupDonePage() {
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        <Finish />
      </div>
    </main>
  );
}
