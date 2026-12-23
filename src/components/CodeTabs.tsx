"use client";

import { useState } from "react";
import { highlight } from "@/lib/highlight";
import { BASE_URL, CREATE_CURL, CREATE_PY, WEBHOOK_SAMPLE } from "@/app/docs/samples";

// 开发者区的示例代码：都是现在就能调通的真实接口（和 /docs 共用同一份示例）。
const NODE = `// 后端创建订单，拿到支付宝收银台链接
const res = await fetch("${BASE_URL}/api/vibe/orders", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.BBPAY_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    out_trade_no: "ORDER-1001",
    amount: "9.90",
    subject: "AI 简历润色 · 单次",
    return_url: "https://your.site/thanks",
  }),
})
const { pay_url } = await res.json()
// 把买家带到 pay_url，付完支付宝跳回 return_url`;

// Webhook 只展示 JSON 正文
const HOOK = WEBHOOK_SAMPLE.slice(WEBHOOK_SAMPLE.indexOf("{"));

const CODE = {
  node: highlight(NODE),
  py: highlight(CREATE_PY),
  curl: highlight(CREATE_CURL),
  hook: highlight(`// POST https://your.site/api/bbpay-webhook\n${HOOK}`),
} as const;

type Lang = keyof typeof CODE;
const TABS: { id: Lang; label: string; file: string }[] = [
  { id: "node", label: "Node.js", file: "checkout.ts" },
  { id: "py", label: "Python", file: "checkout.py" },
  { id: "curl", label: "cURL", file: "terminal" },
  { id: "hook", label: "Webhook", file: "payment.succeeded.json" },
];

/** 首页开发者区的代码窗：标签下方的高亮条滑动切换，代码淡入。 */
export function CodeTabs() {
  const [idx, setIdx] = useState(0);
  const cur = TABS[idx];
  return (
    <div className="ct">
      <div className="ct-bar">
        <div className="ct-tabs" role="tablist" aria-label="代码语言" style={{ ["--n" as string]: TABS.length, ["--i" as string]: idx }}>
          {TABS.map((t, i) => (
            <button key={t.id} type="button" role="tab" aria-selected={idx === i} onClick={() => setIdx(i)}>
              {t.label}
            </button>
          ))}
          <span className="ct-ind" aria-hidden="true" />
        </div>
        <span className="ct-file">{cur.file}</span>
      </div>
      <pre key={cur.id} className="ct-code" dangerouslySetInnerHTML={{ __html: CODE[cur.id] }} />
    </div>
  );
}
