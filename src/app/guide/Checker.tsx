"use client";

import { useState } from "react";
import { evaluate, summary, SUBJECT_LABEL, type Answers, type Level, type Subject } from "./rules";

const LEVEL: Record<Level, { label: string; cls: string }> = {
  best: { label: "推荐", cls: "ok" },
  ok: { label: "可以用", cls: "info" },
  trial: { label: "仅试用", cls: "warn" },
  no: { label: "不适合", cls: "bad" },
};

/** 一分钟自查：三个问题 → 能签哪些产品、额度多少、下一步做什么。 */
export function Checker() {
  const [a, setA] = useState<Answers>({ subject: "person", icp: false, store: false });
  const rows = evaluate(a);
  const s = summary(a);

  return (
    <div className="gd-check">
      <div className="gd-qs">
        <fieldset>
          <legend>1. 你的支付宝账号是什么主体？</legend>
          <div className="gd-seg" role="radiogroup">
            {(Object.keys(SUBJECT_LABEL) as Subject[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={a.subject === k}
                className={a.subject === k ? "on" : ""}
                onClick={() => setA({ ...a, subject: k })}
              >
                {SUBJECT_LABEL[k]}
              </button>
            ))}
          </div>
        </fieldset>
        <YesNo
          legend="2. 网站有 ICP 备案，且备案主体和支付宝账号是同一个人或同一家公司？"
          value={a.icp}
          onChange={(icp) => setA({ ...a, icp })}
        />
        <YesNo
          legend="3. 有真实的线下门店，能拍店铺招牌和店内照片？"
          value={a.store}
          onChange={(store) => setA({ ...a, store })}
        />
      </div>

      <div className="gd-result" aria-live="polite">
        <h4>{s.title}</h4>
        <ol>
          {s.steps.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ol>
        <ul className="gd-prods">
          {rows.map((r) => (
            <li key={r.key} className={`lv-${r.level}`}>
              <div className="gd-prod-h">
                <b>{r.name}</b>
                {r.channel && <code>channel={r.channel}</code>}
                <span className={`chip ${LEVEL[r.level].cls}`}>{LEVEL[r.level].label}</span>
              </div>
              <p>{r.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function YesNo({ legend, value, onChange }: { legend: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="gd-seg" role="radiogroup">
        <button type="button" role="radio" aria-checked={value} className={value ? "on" : ""} onClick={() => onChange(true)}>
          有
        </button>
        <button type="button" role="radio" aria-checked={!value} className={!value ? "on" : ""} onClick={() => onChange(false)}>
          没有
        </button>
      </div>
    </fieldset>
  );
}
