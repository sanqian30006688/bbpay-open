import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { alipayFor } from "@/lib/alipay/client";
import { isAdmin } from "@/lib/admin/session";
import { bjToday } from "@/lib/admin/access";
import { graceUntil, isSuspended } from "@/lib/billing/rules";
import { logoutAction } from "@/app/actions/auth";
import { Icon } from "./icons";
import { SideNav, MobileNav } from "./Nav";
import { HelpFoot } from "./guide";
import { nowpayEnabled } from "@/lib/nowpay/store";

export const metadata: Metadata = { title: "商户后台 · BBpay" };

/** 商户后台外框：没登录会被 requireMerchant 跳到 /login。 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const m = await requireMerchant();
  const liveOn = alipayFor("live") !== null;
  // 到期提醒：已到期，或 3 天内到期
  const today = bjToday();
  const soon = bjToday(new Date(Date.now() + 3 * 86400_000));
  const expiry = m.trial ? "trial" : m.paidUntil === null ? null
    : isSuspended(m.paidUntil, today) ? "suspended"
    : m.paidUntil < today ? "grace"
    : m.paidUntil <= soon ? "soon" : null;
  return (
    <div className="dash">
      <aside className="side" aria-label="后台导航">
        <Logo />
        <div className="acct">
          <span className="av">{(Array.from(m.name)[0] ?? "").toUpperCase()}</span>
          <div>{m.name}<small>{m.email}</small></div>
        </div>
        <SideNav nowpay={nowpayEnabled()} />
        {isAdmin(m) && (
          <>
            <div className="grp">平台</div>
            <Link href="/admin">{Icon.shield}平台总后台</Link>
          </>
        )}
        <form action={logoutAction} className="logout">
          <button type="submit">{Icon.me}退出登录</button>
        </form>
        {!liveOn && <div className="env">测试模式 · 付款用支付宝沙箱账号，里面是假钱</div>}
      </aside>
      <div className="main">
        {expiry && (
          <Link className={`expire-bar ${expiry === "soon" ? "" : expiry === "trial" ? "info" : "bad"}`} href={expiry === "trial" ? "/dashboard" : "/dashboard/account"}>
            {expiry === "trial"
              ? "免费体验中：现在不用付钱。照首页的步骤做，支付宝那边能收款了，再付第一个月月费。看我做到哪一步了 →"
              : expiry === "suspended"
              ? `月费已于 ${m.paidUntil} 到期，收款已经暂停（买家下不了单）。点这里续费，付完马上恢复 →`
              : expiry === "grace"
                ? `月费已于 ${m.paidUntil} 到期，收款还能用到 ${graceUntil(m.paidUntil!)}，之后会暂停。点这里续费 →`
                : `月费将于 ${m.paidUntil} 到期。不会自动扣款，要继续用请手动续费，点这里 →`}
          </Link>
        )}
        {children}
        <HelpFoot />
      </div>
      <MobileNav />
    </div>
  );
}
