"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction, type FormState } from "@/app/actions/auth";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action}>
      <label className="field">
        邮箱
        <input type="email" name="email" required autoComplete="email" defaultValue={state.email} />
      </label>
      <label className="field">
        <span className="field-row">密码<Link href="/forgot">忘记密码？</Link></span>
        <input type="password" name="password" required autoComplete="current-password" />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "正在登录…" : "登录"}
      </button>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      <p className="form-alt">还没有账号？<Link href="/signup">去开通</Link></p>
    </form>
  );
}
