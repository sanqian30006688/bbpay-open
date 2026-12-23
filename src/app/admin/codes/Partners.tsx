"use client";

import { useActionState } from "react";
import { CopyButton } from "@/app/dashboard/CopyButton";
import { createPartnerAction, rotatePartnerAction, type PartnerState } from "./actions";

function KeyReveal({ state, what }: { state: PartnerState; what: string }) {
  if (!state.key) return null;
  return (
    <div className="keyreveal" role="status" style={{ marginTop: 12, maxWidth: 420, whiteSpace: "normal" }}>
      <b>{state.name} 的{what}：</b>只显示这一次，请复制后交给合作方配置（不要发在公开的地方）。
      <code style={{ wordBreak: "break-all", whiteSpace: "normal" }}>{state.key}</code>
      <CopyButton text={state.key} />
    </div>
  );
}

/** 新建合作方。 */
export function NewPartner() {
  const [state, action, pending] = useActionState<PartnerState, FormData>(createPartnerAction, {});
  return (
    <>
      <form action={action} className="renew" key={state.key ? "done" : "form"}>
        <input name="name" required maxLength={40} placeholder="合作方名称，例如：某某建站平台" aria-label="合作方名称" />
        <input name="daily_limit" type="number" min={1} max={10000} defaultValue={100} aria-label="每日上限" style={{ flex: "0 0 110px", minWidth: 0 }} />
        <button className="btn btn-line btn-sm" type="submit" disabled={pending}>{pending ? "正在创建…" : "新建合作方密钥"}</button>
        {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      </form>
      <KeyReveal state={state} what="密钥" />
    </>
  );
}

/** 换新密钥（旧的立即失效）。 */
export function RotatePartner({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<PartnerState, FormData>(rotatePartnerAction, {});
  return (
    <>
      <form action={action} onSubmit={(e) => { if (!confirm(`换新密钥后，${name} 现在用的密钥会立即失效。继续？`)) e.preventDefault(); }}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="name" value={name} />
        <button className="btn-quiet" type="submit" disabled={pending}>{pending ? "…" : "换新密钥"}</button>
      </form>
      <KeyReveal state={state} what="新密钥" />
    </>
  );
}
