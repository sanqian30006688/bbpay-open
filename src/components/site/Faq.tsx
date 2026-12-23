"use client";

import { useState } from "react";

/** 常见问题：手风琴展开用 grid 行高过渡，所有浏览器都顺滑。 */
export function Faq({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="mk-faq">
      {items.map((it, i) => {
        const on = open === i;
        return (
          <div key={it.q} className={`mk-qa${on ? " on" : ""}`}>
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? -1 : i)}>
              <span>{it.q}</span>
              <i aria-hidden="true" />
            </button>
            <div className="mk-qa-body" role="region">
              <div><p>{it.a}</p></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
