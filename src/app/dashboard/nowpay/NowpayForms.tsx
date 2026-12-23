"use client";

import { useActionState, useState } from "react";
import {
  createProductAction, setupChargeAction, toggleProductAction,
  type CreateProductState, type SetupState, type ToggleState,
} from "./actions";

export function CreateProductForm() {
  const [state, action, pending] = useActionState<CreateProductState, FormData>(createProductAction, {});
  const [mode, setMode] = useState("QUANTITY");
  return (
    <form action={action} className="np-form">
      <label className="field">商品名称<input name="name" required maxLength={32} placeholder="例如：AI 简历润色" /></label>
      <label className="field">商品 key<input name="key" required maxLength={48} pattern="[A-Za-z0-9_\-]+" placeholder="例如：resume-pro（接口里用它指代这个商品）" /></label>
      <label className="field">收费方式
        <select name="billing_mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="QUANTITY">次数 / 积分包（按用量扣）</option>
          <option value="ONE_TIME_DURATION">时长包（周 / 月 / 季 / 年）</option>
          <option value="ONE_TIME">永久买断</option>
        </select>
      </label>
      {mode === "QUANTITY" && (
        <label className="field">额度单位
          <select name="quota_unit" defaultValue="COUNT">
            <option value="COUNT">次数</option>
            <option value="POINT">积分</option>
          </select>
        </label>
      )}
      <label className="field">商品页面（可选）<input name="product_url" type="url" placeholder="https://your-site.app/resume" /></label>
      <label className="field">商品图标（可选）<input name="icon_url" type="url" placeholder="https://your-site.app/icon.png" /></label>
      <div className="np-form-foot">
        <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>{pending ? "创建中…" : "创建商品"}</button>
        <span className="prodtype">价格和档位不在这里填：创建后点「设置收费」，在支付宝里设置。</span>
      </div>
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
      {state.ok && <p className="form-msg" role="status">{state.ok}</p>}
    </form>
  );
}

/** 「设置收费」：生成支付宝托管配置页的二维码。 */
export function SetupCharge({ id }: { id: string }) {
  const [state, action, pending] = useActionState<SetupState, FormData>(setupChargeAction, {});
  if (state.qr) {
    return (
      <div className="bind-qr np-qr">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={state.qr} width={180} height={180} alt="即刻收设置收费二维码" />
        <div className="bind-qr-text">
          <h4>用支付宝扫码设置价格</h4>
          <ol>
            <li>用收款的那个支付宝扫码；</li>
            <li>在「即刻收」里设置档位和价格，完成签约；</li>
            <li>审核通过后，回来点「刷新状态」。</li>
          </ol>
          {state.url && <p className="bind-meta">在手机上看这个页面：<a href={state.url}>直接打开</a></p>}
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="row-actions">
      <input type="hidden" name="id" value={id} />
      <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>{pending ? "生成中…" : "设置收费"}</button>
      {state.configured && <span className="chip info" role="status">已设置过，点「刷新状态」</span>}
      {state.error && <span className="chip bad" role="alert">{state.error}</span>}
    </form>
  );
}

export function ToggleSale({ id, enable }: { id: string; enable: boolean }) {
  const [state, action, pending] = useActionState<ToggleState, FormData>(toggleProductAction, {});
  return (
    <form action={action} className="row-actions">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={enable ? "ENABLE" : "DISABLE"} />
      <button className={enable ? "btn btn-line btn-sm" : "btn-quiet"} type="submit" disabled={pending}>
        {pending ? "处理中…" : enable ? "恢复售卖" : "停售"}
      </button>
      {state.error && <span className="chip bad" role="alert">{state.error}</span>}
    </form>
  );
}
