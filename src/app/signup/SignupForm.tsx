"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signupFreeAction, type FormState } from "@/app/actions/auth";
import { PlanOptions } from "@/components/PlanOptions";
import type { PriceView } from "@/lib/billing/promo";

/** 注册表单：免费注册，提交后直接登录进后台（兑换码账号同样直接开通）。 */
export function SignupForm({ defaultPlan, prices }: { defaultPlan: "basic" | "pro"; prices: PriceView }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signupFreeAction, {});
  const [plan, setPlan] = useState<"basic" | "pro">(defaultPlan);
  const [hasCode, setHasCode] = useState(false);
  return (
    <form action={action}>
      <label className="field">
        店铺或网站名称
        <input type="text" name="name" required maxLength={60} placeholder="例如：LingoFix 简历工坊" />
      </label>
      <label className="field">
        邮箱（用来登录）
        <input type="email" name="email" required placeholder="you@example.com" autoComplete="email" defaultValue={state.email} />
      </label>
      <label className="field">
        登录密码
        <input type="password" name="password" required minLength={8} placeholder="至少 8 位，以后可以改" autoComplete="new-password" />
      </label>
      <label className="field">
        你的网站（可选）
        <input type="url" name="site" placeholder="https://your-site.app" />
      </label>
      {hasCode ? (
        <label className="field">
          兑换码
          <input type="text" name="code" required autoComplete="off" spellCheck={false} placeholder="BBP-XXXX-XXXX-XXXX" />
          <span className="field-hint">合作平台已经替你付过费，套餐和时长以兑换码为准。<button type="button" className="btn-quiet" onClick={() => setHasCode(false)}>不用兑换码</button></span>
        </label>
      ) : (
        <label className="field">
          打算用的套餐（付费时还能改）
          <select name="plan" value={plan} onChange={(e) => setPlan(e.target.value as "basic" | "pro")}>
            <PlanOptions prices={prices} />
          </select>
          <span className="field-hint"><button type="button" className="btn-quiet" onClick={() => setHasCode(true)}>有兑换码？</button></span>
        </label>
      )}
      <label className="field-check">
        <input type="checkbox" name="agree" value="yes" required />
        <span>我已阅读并同意 <Link href="/terms" target="_blank">服务协议</Link> 和 <Link href="/privacy" target="_blank">隐私政策</Link></span>
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {hasCode ? (pending ? "正在开通…" : "用兑换码开通") : pending ? "正在注册…" : "免费注册，进入后台"}
      </button>
      <p className="form-note">注册免费。进后台后先授权支付宝，页面会显示你能签哪些收款产品；签好了、要正式收款时再付月费，按月付，随时可以不续。</p>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      <p className="form-alt">已经注册了？<Link href="/login">登录</Link></p>
    </form>
  );
}
