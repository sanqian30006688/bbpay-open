import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { currentMerchant } from "@/lib/merchants/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "登录 · BBpay" };

export default async function LoginPage() {
  if (await currentMerchant().catch(() => null)) redirect("/dashboard");
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        <h1>登录商户后台</h1>
        <p className="sub">查看订单、管理 API 密钥。</p>
        <LoginForm />
      </div>
    </main>
  );
}
