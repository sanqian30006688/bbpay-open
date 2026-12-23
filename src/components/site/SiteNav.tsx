"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";

type Item = { href: string; label: string };

const HOME_LINKS: Item[] = [
  { href: "/#products", label: "收款方式" },
  { href: "/#flow", label: "资金安全" },
  { href: "/#developers", label: "开发者" },
  { href: "/#pricing", label: "价格" },
  { href: "/guide", label: "开通指南" },
  { href: "/docs", label: "文档" },
];

/**
 * 官网顶栏：首页叠在深色首屏上（tone="dark"），滚动后变成毛玻璃；文档、协议页用浅色（tone="light"）。
 * 手机上收进右侧菜单按钮。
 */
export function SiteNav({ tone = "light", tag, links = HOME_LINKS }: { tone?: "dark" | "light"; tag?: string; links?: Item[] }) {
  const [scrolled, setScrolled] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const hero = document.querySelector<HTMLElement>("[data-hero]");
    const on = () => {
      setScrolled(window.scrollY > 8);
      // 深色顶栏滚出首屏后切成浅色毛玻璃，避免深色条压在白色内容上
      if (hero) setPastHero(window.scrollY > hero.offsetHeight - 64);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("nav-open", open);
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className={`sn sn-${tone}${scrolled ? " is-scrolled" : ""}${pastHero ? " is-light" : ""}${open ? " is-open" : ""}`}>
      <div className="wrap sn-in">
        <Logo />
        {tag && <span className="sn-tag">{tag}</span>}
        <nav className="sn-links" aria-label="主导航">
          {links.map((l) => (
            <NavLink key={l.href} {...l} />
          ))}
        </nav>
        <div className="sn-right">
          <Link className="sn-login" href="/login">登录</Link>
          <Link className="btn btn-primary btn-sm sn-cta" href="/signup">
            立即开通<span className="arr" aria-hidden="true">→</span>
          </Link>
          <button
            type="button"
            className="sn-burger"
            aria-label={open ? "关闭菜单" : "打开菜单"}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <i /><i />
          </button>
        </div>
      </div>
      <div className="sn-sheet" onClick={() => setOpen(false)}>
        <nav aria-label="手机导航">
          {links.map((l, i) => (
            <NavLink key={l.href} {...l} i={i} />
          ))}
          <Link href="/login" style={{ ["--i" as string]: links.length }}>登录商户后台</Link>
        </nav>
        <Link className="btn btn-primary" href="/signup">立即开通</Link>
      </div>
    </header>
  );
}

/** 静态文件（llms.txt）用普通链接，页面用 Next 的 Link。 */
function NavLink({ href, label, i }: Item & { i?: number }) {
  const style = i === undefined ? undefined : { ["--i" as string]: i };
  return href.endsWith(".txt") ? <a href={href} style={style}>{label}</a> : <Link href={href} style={style}>{label}</Link>;
}
