"use client";

import { useActionState, useState } from "react";
import { CopyButton } from "@/app/dashboard/CopyButton";
import { createMerchantAction, regenerateInviteAction, type InviteState } from "./actions";


/** 显示一次的设置密码链接，附一段可以直接发给商户的话。 */
function LinkReveal({ s }: { s: InviteState }) {
  if (!s.link) return null;
  const msg = `你好${s.name ? `，${s.name}` : ""}！你的 BBpay 账号已开通。打开下面的链接设置登录密码（${s.expiresDays} 天内有效，只能用一次）：\n${s.link}${s.email ? `\n登录邮箱：${s.email}` : ""}`;
  return (
    <div className="keyreveal" role="status">
      {s.emailed
        ? <><b>已发到商户邮箱 {s.email}。</b>也可以复制下面这段话用微信发给他。链接只显示这一次。</>
        : <><b>开通链接已生成。</b>复制下面这段话发给商户（微信、邮件都行）。链接只显示这一次。</>}
      <code style={{ whiteSpace: "pre-wrap" }}>{msg}</code>
      <CopyButton text={msg} />
    </div>
  );
}

/** 手动开通商户（商户线下转账等情况）。平时商户在官网自助付费开通，不需要这里。 */
export function CreateMerchant({ defaultPaidUntil }: { defaultPaidUntil: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<InviteState, FormData>(createMerchantAction, {});
  if (!open) {
    return (
      <div className="create-row">
        <button className="btn btn-line btn-sm" type="button" onClick={() => setOpen(true)}>+ 手动开通商户</button>
      </div>
    );
  }
  return (
    <div className="panel" id="new" style={{ marginTop: 16 }}>
      <div className="panel-h">
        <h3>手动开通商户</h3>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setOpen(false)}>收起</button>
      </div>
      {state.link ? <LinkReveal s={state} /> : (
        <form action={action} className="admin-form">
          <label className="field">店铺名称<input name="name" required maxLength={60} /></label>
          <label className="field">登录邮箱<input name="email" type="email" required /></label>
          <label className="field">网站（可选）<input name="site" type="url" placeholder="https://" /></label>
          <label className="field">套餐
            <select name="plan" defaultValue="basic">
              <option value="basic">基础版 · ¥68 / 月</option>
              <option value="pro">专业版 · ¥118 / 月</option>
            </select>
          </label>
          <label className="field">已付至（北京时间）<input name="paidUntil" type="date" defaultValue={defaultPaidUntil} /></label>
          <div className="admin-form-actions">
            <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>{pending ? "正在开通…" : "开通并生成链接"}</button>
            <span className="prodtype">只在商户线下付款时用。商户用链接自己设密码，你不会看到他的密码。</span>
          </div>
          {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
        </form>
      )}
    </div>
  );
}

/** 列表里「新链接」：给还没设密码的商户重新生成开通链接。 */
export function RegenerateInvite({ id, name, email }: { id: string; name: string; email: string }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(regenerateInviteAction, {});
  return (
    <div className="inline-invite">
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-quiet" type="submit" disabled={pending}>{pending ? "…" : state.link ? "再生成" : "新链接"}</button>
      </form>
      {state.link && <div className="inline-pop"><LinkReveal s={{ ...state, name, email }} /></div>}
      {state.error && <span className="form-msg err">{state.error}</span>}
    </div>
  );
}
