"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction, type FormState } from "@/app/actions/auth";

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(forgotPasswordAction, {});
  if (state.ok) {
    return (
      <div className="applied" role="status">
        <div className="big-tick">✓</div>
        <h2>邮件已发送</h2>
        <p>如果 {state.email} 开通过 BBpay，几分钟内会收到一封重设密码的邮件，链接 60 分钟内有效。没收到的话看看垃圾邮件箱。</p>
        <p className="form-alt"><Link href="/login">回到登录</Link></p>
      </div>
    );
  }
  return (
    <form action={action}>
      <label className="field">
        邮箱
        <input type="email" name="email" required autoComplete="email" defaultValue={state.email} />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "正在发送…" : "发送重设邮件"}</button>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      <p className="form-alt"><Link href="/login">想起来了，去登录</Link></p>
    </form>
  );
}
