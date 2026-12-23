"use client";

import { useActionState, useState } from "react";
import { changePasswordAction, redeemAction, renewAction, type FormState } from "@/app/actions/auth";
import { PlanOptions } from "@/components/PlanOptions";
import { yuan, type PriceView } from "@/lib/billing/promo";
import type { StripeMode } from "@/lib/billing/stripe-rules";

export function RenewForm({ plan: current, prices, stripe = "off", first = false }: { plan: "basic" | "pro"; prices: PriceView; stripe?: StripeMode; first?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renewAction, {});
  const [plan, setPlan] = useState(current);
  const [via, setVia] = useState<"alipay" | "wechat">("alipay");
  return (
    <form action={action} className="renew">
      <select name="plan" value={plan} onChange={(e) => setPlan(e.target.value as "basic" | "pro")} aria-label="续费套餐">
        <PlanOptions prices={prices} />
      </select>
      <button className="btn btn-primary btn-sm" type="submit" disabled={pending} onClick={() => setVia("alipay")}>
        {pending && via === "alipay" ? (stripe === "all" ? "正在跳转收银台…" : "正在跳转支付宝…")
          : `${stripe === "wechat" ? "支付宝" : ""}${first ? "付第一个月" : "续费 1 个月"} · ¥${yuan(prices.now[plan])}`}
      </button>
      {stripe === "wechat" && (
        <button className="btn btn-line btn-sm" type="submit" name="pay" value="wechat" disabled={pending} onClick={() => setVia("wechat")}>
          {pending && via === "wechat" ? "正在跳转收银台…" : first ? "微信付" : "微信续费"}
        </button>
      )}
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
    </form>
  );
}

/** 合作平台（比如建站平台）发的兑换码：兑换后有效期顺延，套餐以码为准。 */
export function RedeemForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(redeemAction, {});
  return (
    <form action={action} className="renew" key={state.ok ? "done" : "form"}>
      <input type="text" name="code" required autoComplete="off" spellCheck={false} placeholder="有兑换码？BBP-XXXX-XXXX-XXXX" aria-label="兑换码" />
      <button className="btn btn-line btn-sm" type="submit" disabled={pending}>{pending ? "正在兑换…" : "兑换"}</button>
      {state.ok && <p className="form-msg" role="status">兑换成功，有效期已更新。</p>}
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
    </form>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, {});
  return (
    <form action={action} key={state.ok ? "done" : "form"}>
      <label className="field">当前密码<input type="password" name="old" required autoComplete="current-password" /></label>
      <label className="field">新密码<input type="password" name="password" required minLength={8} placeholder="至少 8 位" autoComplete="new-password" /></label>
      <label className="field">再输一次新密码<input type="password" name="password2" required minLength={8} autoComplete="new-password" /></label>
      <button className="btn btn-line btn-sm" type="submit" disabled={pending} style={{ marginTop: 16 }}>
        {pending ? "正在保存…" : "保存新密码"}
      </button>
      {state.ok && <p className="form-msg" role="status">密码已更新。</p>}
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
    </form>
  );
}

