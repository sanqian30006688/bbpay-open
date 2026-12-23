import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { merchantByInvite } from "@/lib/merchants/accounts";
import { SetupForm } from "./SetupForm";

export const metadata: Metadata = { title: "设置密码 · BBpay", robots: { index: false } };

/** 设置密码 /setup/<token>：平台手动开通后的首次设密码，或者忘记密码后重设。 */
export default async function SetupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await merchantByInvite(token);
  const reset = found?.kind === "reset";
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        {found ? (
          <>
            <h1>{reset ? "设置新密码" : `欢迎，${found.merchant.name}`}</h1>
            <p className="sub">
              {reset
                ? "设好新密码后会直接登录，其他设备上的登录会全部退出。"
                : "你的 BBpay 账号已开通。设置一个登录密码，就能进后台创建 API Key。"}
            </p>
            <SetupForm token={token} email={found.merchant.email} reset={reset} />
          </>
        ) : (
          <>
            <h1>链接已失效</h1>
            <p className="sub">这个链接已经用过、过期了，或者不存在。忘记密码的话可以重新发一封找回邮件。</p>
            <p className="form-alt"><Link href="/forgot">重新找回密码</Link> · <Link href="/login">去登录</Link></p>
          </>
        )}
      </div>
    </main>
  );
}
