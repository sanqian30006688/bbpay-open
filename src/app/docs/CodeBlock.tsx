"use client";

import { useState } from "react";

type Item = { label: string; code: string };

/** 文档里的代码块：多个语言时显示切换标签，右上角一键复制。 */
export function CodeBlock({ items }: { items: Item[] }) {
  const [i, setI] = useState(0);
  const [copied, setCopied] = useState(false);
  const cur = items[Math.min(i, items.length - 1)];
  return (
    <div className="doc-code">
      <div className="doc-code-bar">
        <div className="doc-code-tabs" role="tablist">
          {items.map((it, n) => (
            <button
              key={it.label}
              type="button"
              role="tab"
              aria-selected={n === i}
              className={n === i ? "on" : undefined}
              onClick={() => setI(n)}
            >
              {it.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="doc-copy"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(cur.code);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            } catch {
              /* 浏览器不允许就算了，用户可以手动选中复制 */
            }
          }}
        >
          {copied ? "已复制" : "复制"}
        </button>
      </div>
      <pre>{cur.code}</pre>
    </div>
  );
}
