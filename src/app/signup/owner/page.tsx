import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { currentMerchant } from "@/lib/merchants/session";
import { OwnerSignupForm } from "./OwnerSignupForm";

export const metadata: Metadata = { title: "管理员注册 · BBpay", robots: { index: false } };

/** 管理员第一次建账号用（不在任何地方挂链接）。只接受 ADMIN_EMAILS 里的邮箱。 */
export default async function OwnerSignupPage() {
  if (await currentMerchant().catch(() => null)) redirect("/dashboard");
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        <h1>管理员注册</h1>
        <p className="sub">只有管理员名单（ADMIN_EMAILS）里的邮箱能在这里注册。我们会往这个邮箱发设置密码的链接。商户请到「开通」页注册。</p>
        <OwnerSignupForm />
      </div>
    </main>
  );
}
