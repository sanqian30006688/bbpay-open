import type { ReactNode } from "react";
import { SiteNav } from "./site/SiteNav";
import { SiteFooter } from "./SiteFooter";
import { LEGAL_VERSION } from "@/lib/legal";

const LEGAL_LINKS = [
  { href: "/", label: "首页" },
  { href: "/docs", label: "文档" },
  { href: "/terms", label: "服务协议" },
  { href: "/privacy", label: "隐私政策" },
];

/** 服务协议、隐私政策共用的版式：沿用文档页的顶栏和正文样式。 */
export function LegalPage({ title, lede, children }: { title: string; lede: ReactNode; children: ReactNode }) {
  return (
    <>
      <SiteNav tone="light" tag={title} links={LEGAL_LINKS} />
      <div className="wrap legal-shell">
        <article className="doc">
          <h1>{title}</h1>
          <p className="doc-small">版本：{LEGAL_VERSION}　生效日期：{LEGAL_VERSION}</p>
          <p className="doc-lede">{lede}</p>
          {children}
        </article>
      </div>
      <SiteFooter />
    </>
  );
}
