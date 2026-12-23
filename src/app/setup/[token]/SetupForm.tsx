"use client";

import { useActionState } from "react";
import { setupPasswordAction, type FormState } from "@/app/actions/auth";

export function SetupForm({ token, email, reset }: { token: string; email: string; reset?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(setupPasswordAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <label className="field">
        登录邮箱
        <input type="email" value={email} readOnly autoComplete="username" />
      </label>
      <label className="field">
        {reset ? "新密码" : "设置密码"}
        <input type="password" name="password" required minLength={8} placeholder="至少 8 位" autoComplete="new-password" />
      </label>
      <label className="field">
        再输一次
        <input type="password" name="password2" required minLength={8} autoComplete="new-password" />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "正在设置…" : reset ? "保存新密码并登录" : "设置密码并进入后台"}
      </button>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
    </form>
  );
}
