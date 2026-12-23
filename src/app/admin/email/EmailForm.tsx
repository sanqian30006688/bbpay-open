"use client";

import { useActionState } from "react";
import { sendMerchantEmailAction, type SendState } from "./actions";
import { CONTACT_EMAIL } from "@/lib/legal";

/** 给商户写邮件：选商户、填主题和正文，以支持邮箱发出。 */
export function EmailForm({ merchants, defaults }: {
  merchants: { id: string; label: string }[];
  defaults: { merchant?: string; subject?: string; body?: string };
}) {
  const [state, action, pending] = useActionState<SendState, FormData>(sendMerchantEmailAction, {});
  return (
    <form action={action} key={state.sentTo ?? "form"}>
      <label className="field">
        收件商户
        <select name="merchant" required defaultValue={defaults.merchant ?? ""}>
          <option value="" disabled>选一个商户</option>
          {merchants.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <label className="field">
        主题
        <input type="text" name="subject" required maxLength={120} defaultValue={defaults.subject} />
      </label>
      <label className="field">
        正文（纯文本，空一行分段）
        <textarea name="body" required maxLength={5000} rows={14} defaultValue={defaults.body} />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "正在发送…" : `以 ${CONTACT_EMAIL} 发送`}</button>
      {state.sentTo && <p className="form-msg" role="status">已发给 {state.sentTo}。</p>}
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
    </form>
  );
}
