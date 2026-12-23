"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/app/dashboard/icons";

const ITEMS = [
  { href: "/admin", label: "总览", short: "总览", icon: Icon.overview },
  { href: "/admin/merchants", label: "商户", short: "商户", icon: Icon.shop },
  { href: "/admin/orders", label: "全部订单", short: "订单", icon: Icon.orders },
  { href: "/admin/codes", label: "兑换码", short: "兑换码", icon: Icon.ticket },
  { href: "/admin/email", label: "给商户发邮件", short: "邮件", icon: Icon.docs },
  { href: "/admin/system", label: "系统状态", short: "系统", icon: Icon.pulse },
] as const;

export function AdminSideNav() {
  const path = usePathname();
  return (
    <>
      {ITEMS.map((i) => (
        <Link key={i.href} className={path === i.href ? "on" : undefined} href={i.href}>{i.icon}{i.label}</Link>
      ))}
    </>
  );
}

export function AdminMobileNav() {
  const path = usePathname();
  return (
    <nav className="mobile-tabs" aria-label="总后台导航">
      {ITEMS.map((i) => (
        <Link key={i.href} className={path === i.href ? "on" : undefined} href={i.href}>{i.icon}{i.short}</Link>
      ))}
    </nav>
  );
}
