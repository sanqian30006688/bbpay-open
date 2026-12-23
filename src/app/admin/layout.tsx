import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { isAdmin, requireAdmin } from "@/lib/admin/session";
import { currentMerchant } from "@/lib/merchants/session";
import { logoutAction } from "@/app/actions/auth";
import { Icon } from "@/app/dashboard/icons";
import { AdminSideNav, AdminMobileNav } from "./Nav";
import { alipayFor } from "@/lib/alipay/client";

/** 只给管理员显示总后台标题；其他人看到的 404 页不能透露这里是总后台。 */
export async function generateMetadata(): Promise<Metadata> {
  const admin = isAdmin(await currentMerchant());
  return admin ? { title: "平台总后台 · BBpay", robots: { index: false } } : { robots: { index: false } };
}

/** 平台总后台外框：只有 ADMIN_EMAILS 里的账号能进，其他人看到 404。 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const m = await requireAdmin();
  // 配了正式收款应用后，平台上同时有测试和正式订单，不再整体标成沙箱
  const sandbox = alipayFor("live") === null;
  return (
    <div className="dash admin">
      <aside className="side" aria-label="总后台导航">
        <Logo />
        <div className="acct">
          <span className="av admin-av">{Icon.shield}</span>
          <div>平台总后台<small>{m.email}</small></div>
        </div>
        <AdminSideNav />
        <div className="grp">切换</div>
        <Link href="/dashboard">{Icon.back}我的商户后台</Link>
        <form action={logoutAction} className="logout">
          <button type="submit">{Icon.me}退出登录</button>
        </form>
        {sandbox && <div className="env">沙箱模式 · 所有交易都是沙箱数据</div>}
      </aside>
      <div className="main">{children}</div>
      <AdminMobileNav />
    </div>
  );
}
