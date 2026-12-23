"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ownerSignupAction, type FormState } from "@/app/actions/auth";

/** 管理员建自己的账号：只填邮箱，设置密码的链接发到这个邮箱（证明邮箱是你的）。 */
export function OwnerSignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(ownerSignupAction, {});
  if (state.ok) {
    return (
      <p className="form-msg" role="status">
        如果 {state.email} 在管理员名单（ADMIN_EMAILS）里，设置密码的链接已经发过去了，7 天内有效（10 分钟内只发一封）。
        没配发信服务时，链接在服务器日志里。已经设过密码的，请用 <Link href="/forgot">忘记密码</Link>。
      </p>
    );
  }
  return (
    <form action={action}>
      <label className="field">
        管理员邮箱
        <input type="email" name="email" required placeholder="you@example.com" autoComplete="email" defaultValue={state.email} />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "正在发送…" : "发送设置密码链接"}
      </button>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      <p className="form-alt">已有账号？<Link href="/login">登录</Link></p>
    </form>
  );
}
