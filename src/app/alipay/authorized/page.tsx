import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "支付宝授权 · BBpay", robots: { index: false } };

const REASONS: Record<string, string> = {
  expired: "授权链接已经用过或超过 30 分钟。请回到 BBpay 后台「收款账户」重新生成二维码。",
  exchange_failed: "支付宝没有确认这次授权。请确认你的支付宝账号已开通「电脑网站支付」，然后在后台重新生成二维码再试一次。",
  not_configured: "BBpay 的支付宝服务暂时不可用，请稍后再试。",
  bad_request: "授权信息不完整。请回到 BBpay 后台「收款账户」重新生成二维码。",
};

/**
 * 授权结果页 /alipay/authorized?status=ok|error&reason=..
 * 商户多半在手机上扫码授权，这里不需要登录，也不显示任何账号信息。
 */
export default async function AuthorizedPage({ searchParams }: { searchParams: Promise<{ status?: string; reason?: string }> }) {
  const { status, reason } = await searchParams;
  const ok = status === "ok";
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        {ok ? (
          <>
            <h1>支付宝已绑定</h1>
            <p className="sub">
              授权成功。之后买家付的钱会直接进你自己的支付宝账户，BBpay 不经手资金。
              如果你是在手机上扫的码，现在可以关掉这个页面，电脑上的后台会自动刷新。
            </p>
            <p className="form-alt"><Link href="/dashboard/alipay">去后台查看</Link></p>
          </>
        ) : (
          <>
            <h1>授权没有完成</h1>
            <p className="sub">{REASONS[reason ?? ""] ?? REASONS.bad_request}</p>
            <p className="form-alt"><Link href="/dashboard/alipay">回到后台</Link></p>
          </>
        )}
      </div>
    </main>
  );
}
