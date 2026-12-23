"use client";

import { useActionState } from "react";
import { CopyButton } from "@/app/dashboard/CopyButton";
import { createCodesAction, type CodesState } from "./actions";

/** 生成兑换码。生成后原文只显示这一次，复制保存好再离开页面。 */
export function CreateCodes() {
  const [state, action, pending] = useActionState<CodesState, FormData>(createCodesAction, {});
  return (
    <div className="panel">
      <div className="panel-h"><h3>生成兑换码</h3></div>
      {state.codes ? (
        <div className="keyreveal" role="status">
          <b>已生成：{state.summary}。</b>兑换码只显示这一次，请复制保存，再发给对方。
          <code style={{ whiteSpace: "pre-wrap" }}>{state.codes.join("\n")}</code>
          <CopyButton text={state.codes.join("\n")} />
        </div>
      ) : (
        <form action={action} className="admin-form">
          <label className="field">来源<input name="source" required maxLength={40} placeholder="合作方名称 / 活动奖励" /></label>
          <label className="field">套餐
            <select name="plan" defaultValue="basic">
              <option value="basic">基础版</option>
              <option value="pro">专业版</option>
            </select>
          </label>
          <label className="field">每个码几个月<input name="months" type="number" min={1} max={24} defaultValue={1} required /></label>
          <label className="field">生成几个<input name="count" type="number" min={1} max={500} defaultValue={1} required /></label>
          <label className="field">备注（可选）<input name="note" maxLength={200} placeholder="例如：某平台 11 月专业版店主" /></label>
          <div className="admin-form-actions">
            <button className="btn btn-primary btn-sm" type="submit" disabled={pending}>{pending ? "正在生成…" : "生成"}</button>
            <span className="prodtype">每个码只能用一次，按月数延长有效期，不是永久免费。</span>
          </div>
          {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
        </form>
      )}
    </div>
  );
}
