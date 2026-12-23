import type { ReactNode } from "react";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/legal";
import { TRUST_POINTS, type Failure, type GuideStep } from "@/lib/alipay/setup-guide";

/**
 * 后台里的操作指引小组件（纯展示，服务端渲染）。
 * 写给完全不懂技术的商户：编号的步骤、要准备什么、能展开的详细说明、放心用的几句话。
 */

/** 编号步骤：一步只做一件事。 */
export function Steps({ items, compact = false }: { items: GuideStep[]; compact?: boolean }) {
  return (
    <ol className={`g-steps${compact ? " sm" : ""}`}>
      {items.map((s) => (
        <li key={s.t}>
          <b>{s.t}</b>
          {s.d && <span>{s.d}</span>}
        </li>
      ))}
    </ol>
  );
}

/** 一排进度点：做完的打钩，当前的高亮。at = 当前步骤的下标；at 等于步骤数表示全部做完。 */
export function Rail({ items, at, label }: { items: string[]; at: number; label: string }) {
  return (
    <ol className="jr-rail" aria-label={label}>
      {items.map((t, n) => {
        const state = n < at ? "done" : n === at ? "now" : "todo";
        return (
          <li key={t} className={state} aria-current={state === "now" ? "step" : undefined}>
            <i>{state === "done" ? "✓" : n + 1}</i>
            <span>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** 「要准备什么」清单。 */
export function Checklist({ items }: { items: string[] }) {
  return (
    <ul className="g-check">
      {items.map((t) => <li key={t}>{t}</li>)}
    </ul>
  );
}

/** 可以展开的详细说明（不用 JS）。 */
export function More({ title, children, open = false, id }: { title: ReactNode; children: ReactNode; open?: boolean; id?: string }) {
  return (
    <details className="g-more" open={open} id={id}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

/** 放心用：钱去哪、什么时候付费、收什么钱、找谁。 */
export function Trust() {
  return (
    <div className="trust" aria-label="放心用">
      {TRUST_POINTS.map((p) => (
        <div key={p.t}>
          <b>{p.t}</b>
          {p.d}
        </div>
      ))}
    </div>
  );
}

/** 每一页底部：卡住了怎么办。 */
export function HelpFoot() {
  return (
    <p className="help-foot">
      卡住了？先看 <Link href="/dashboard/help">操作指引和常见问题</Link>。
      还不行就把卡住的那一页截图，发到 <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>，我们帮你看。
    </p>
  );
}

/** 常见报错对照：你看到了什么 → 什么意思 → 怎么办。 */
export function FailureList({ items }: { items: Failure[] }) {
  return (
    <div className="g-fails">
      {items.map((f) => (
        <More key={f.see} title={f.see}>
          <dl className="g-qa">
            <div><dt>什么意思</dt><dd>{f.means}</dd></div>
            <div><dt>怎么办</dt><dd>{f.fix}</dd></div>
          </dl>
        </More>
      ))}
    </div>
  );
}

/** 页面顶部的一句大白话说明，比 .sub 大一号。 */
export function Lede({ children }: { children: ReactNode }) {
  return <p className="lede">{children}</p>;
}
