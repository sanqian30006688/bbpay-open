import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "找回密码 · BBpay" };

/** 忘记密码 /forgot：填邮箱，收重设密码邮件。 */
export default function ForgotPage() {
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        <h1>找回密码</h1>
        <p className="sub">填你开通时用的邮箱，我们会发一封重设密码的邮件。</p>
        <ForgotForm />
      </div>
    </main>
  );
}
