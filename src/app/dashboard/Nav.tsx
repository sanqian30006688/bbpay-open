"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

const MAIN = [
  { href: "/dashboard", label: "首页", icon: Icon.overview },
  { href: "/dashboard/alipay", label: "收款账户", icon: Icon.shop },
  { href: "/dashboard/orders", label: "订单", icon: Icon.orders },
] as const;

const CONNECT = [
  { href: "/dashboard/connect", label: "怎么接入", icon: Icon.route },
  { href: "/dashboard/epay", label: "易支付（免代码）", icon: Icon.plug },
  { href: "/dashboard/keys", label: "API 密钥", icon: Icon.keys },
  { href: "/dashboard/webhook", label: "到账通知", icon: Icon.webhook },
  { href: "/docs", label: "开发文档", icon: Icon.docs },
] as const;

const HELP = { href: "/dashboard/help", label: "操作指引", icon: Icon.help } as const;
const ACCOUNT = { href: "/dashboard/account", label: "账号与续费", icon: Icon.settings } as const;

/** 首页只在正好是 /dashboard 时高亮；其他页面连同子页面一起高亮（/dashboard/alipay/open 也算收款账户）。 */
function isOn(path: string, href: string): boolean {
  return href === "/dashboard" ? path === href : path === href || path.startsWith(`${href}/`);
}

/** 侧边栏导航（高亮当前页）。按商户做事的顺序排：先收款账户，再接到网站，卡住了看操作指引。 */
export function SideNav({ nowpay = false }: { nowpay?: boolean }) {
  const path = usePathname();
  const cls = (href: string) => (isOn(path, href) ? "on" : undefined);
  return (
    <>
      {MAIN.map((i) => (
        <Link key={i.href} className={cls(i.href)} href={i.href}>{i.icon}{i.label}</Link>
      ))}
      {nowpay && <Link className={cls("/dashboard/nowpay")} href="/dashboard/nowpay">{Icon.products}即刻收商品</Link>}
      <div className="grp">接到你的网站</div>
      {CONNECT.map((i) => (
        <Link key={i.href} className={cls(i.href)} href={i.href}>{i.icon}{i.label}</Link>
      ))}
      <div className="grp">帮助</div>
      <Link className={cls(HELP.href)} href={HELP.href}>{HELP.icon}{HELP.label}</Link>
      <div className="grp">账号</div>
      <Link className={cls(ACCOUNT.href)} href={ACCOUNT.href}>{ACCOUNT.icon}{ACCOUNT.label}</Link>
    </>
  );
}

/** 手机底部导航：五个最常用的入口。密钥、到账通知、易支付从「接入」页进，操作指引在每页底部。 */
export function MobileNav() {
  const path = usePathname();
  const cls = (href: string) => (isOn(path, href) ? "on" : undefined);
  const connectOn = ["/dashboard/connect", "/dashboard/keys", "/dashboard/webhook", "/dashboard/epay"].some((h) => isOn(path, h));
  return (
    <nav className="mobile-tabs" aria-label="后台导航">
      <Link className={cls("/dashboard")} href="/dashboard">{Icon.overview}首页</Link>
      <Link className={cls("/dashboard/alipay")} href="/dashboard/alipay">{Icon.shop}收款账户</Link>
      <Link className={cls("/dashboard/orders")} href="/dashboard/orders">{Icon.orders}订单</Link>
      <Link className={connectOn ? "on" : undefined} href="/dashboard/connect">{Icon.route}接入</Link>
      <Link className={cls("/dashboard/account")} href="/dashboard/account">{Icon.settings}账号</Link>
    </nav>
  );
}
