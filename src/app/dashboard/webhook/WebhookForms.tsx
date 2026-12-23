"use client";

import { useActionState, useState } from "react";
import { CopyButton } from "../CopyButton";
import { saveWebhookAction, sendTestAction, type TestState, type WebhookFormState } from "./actions";

export function EndpointForm({ url }: { url: string | null }) {
  const [state, action, pending] = useActionState<WebhookFormState, FormData>(saveWebhookAction, {});
  return (
    <form action={action} className="hook-form">
      <input name="url" type="url" required defaultValue={url ?? ""} placeholder="https://your-site.app/api/bbpay-webhook" aria-label="接收通知的地址" />
      <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>{pending ? "保存中…" : url ? "更新地址" : "保存"}</button>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      {state.ok && <p className="form-msg" role="status">{state.ok}</p>}
    </form>
  );
}

export function SecretBox({ secret }: { secret: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="secret">
      <code>{show ? secret : `${secret.slice(0, 10)}${"•".repeat(24)}`}</code>
      <button type="button" onClick={() => setShow((v) => !v)}>{show ? "隐藏" : "显示"}</button>
      <CopyButton text={secret} />
    </div>
  );
}

export function TestButton() {
  const [state, action, pending] = useActionState<TestState>(sendTestAction, {});
  return (
    <form action={action} className="hook-test">
      <button className="btn btn-line btn-sm" type="submit" disabled={pending}>{pending ? "发送中…" : "发送测试通知"}</button>
      {state.result && <span className={`chip ${state.ok ? "ok" : "bad"}`} role="status">{state.result}</span>}
    </form>
  );
}
