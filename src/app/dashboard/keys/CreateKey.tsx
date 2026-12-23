"use client";

import type { ReactNode } from "react";
import { useActionState, useState } from "react";
import { createKeyAction, revokeKeyAction, type CreateKeyState } from "./actions";
import { CopyButton } from "../CopyButton";

/**
 * 创建 API 密钥：两张卡片分别讲「测试密钥」和「正式密钥」是干什么的，各带一个创建按钮。
 * 新密钥只在这里显示一次。liveNote = 正式密钥现在还不能收款的原因（没绑定、没开通产品、没付月费）。
 */
export function CreateKey({ test, live, liveNote }: { test: boolean; live: boolean; liveNote?: ReactNode }) {
  const [state, action, pending] = useActionState<CreateKeyState, FormData>(createKeyAction, {});
  return (
    <form action={action}>
      <div className="key-kinds">
        {test && (
          <div className="key-kind">
            <div className="prod-h"><h4>测试密钥</h4><span className="chip info">假钱，练手用</span></div>
            <p>用来检查网站有没有接对。不会真的扣款，也收不到真钱。注册了就能用，不用绑定支付宝。</p>
            <p className="prodtype">以 <span className="mono">bbp_test_</span> 开头。拿真的支付宝去付测试订单会提示无效，这是正常的。</p>
            <button className="btn btn-line" type="submit" name="mode" value="test" disabled={pending}>创建测试密钥</button>
          </div>
        )}
        {live && (
          <div className="key-kind">
            <div className="prod-h"><h4>正式密钥</h4><span className="chip ok">真钱，直接进你的支付宝</span></div>
            <p>网站正式收款用。买家付的钱由支付宝直接打进你绑定的支付宝。</p>
            {liveNote
              ? <p className="g-warn" style={{ marginTop: 0 }}>{liveNote}</p>
              : <p className="prodtype">以 <span className="mono">bbp_live_</span> 开头。接口和测试密钥完全一样，接好以后换一下密钥就行。</p>}
            <button className="btn btn-primary" type="submit" name="mode" value="live" disabled={pending}>创建正式密钥</button>
          </div>
        )}
      </div>
      {state.key && (
        <div className="keyreveal" role="status">
          <b>新密钥创建好了，现在就复制保存。</b>完整的密钥只显示这一次，关掉页面就看不到了（忘了可以再建一个）。
          把它填到你网站服务器的设置里，或者交给帮你做网站的人、AI。不要发到群里，不要写在网页前端代码里。
          <code>{state.key}</code>
          <CopyButton text={state.key} />
        </div>
      )}
      {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
    </form>
  );
}

/** 作废密钥：点一下先问一句。正式密钥作废后网站立刻收不了款，而且恢复不了，不能让人手滑。 */
export function RevokeKey({ id, live }: { id: string; live: boolean }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return <button type="button" className="btn-danger" onClick={() => setConfirming(true)}>作废</button>;
  }
  return (
    <form action={revokeKeyAction} className="key-revoke">
      <input type="hidden" name="id" value={id} />
      <span>{live ? "作废后，正在用这个密钥的网站会立刻收不了款，而且不能恢复。确定吗？" : "作废后这个密钥就不能用了，不能恢复。确定吗？"}</span>
      <button className="btn-danger" type="submit">确定作废</button>
      <button className="btn-quiet" type="button" onClick={() => setConfirming(false)}>取消</button>
    </form>
  );
}
