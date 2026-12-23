"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { startAuthAction, unbindAction, type StartAuthState } from "./actions";

const timeFmt = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });

/**
 * 生成授权二维码，并在商户扫码期间每 4 秒刷新一次页面数据；
 * boundAt 变了（回调已保存新的绑定）就显示成功并停止刷新。
 */
export function AuthPanel({ boundAt }: { boundAt: string | null }) {
  const [state, action, pending] = useActionState<StartAuthState>(startAuthAction, {});
  const router = useRouter();
  const startedWith = useRef<string | null | undefined>(undefined);
  const [expired, setExpired] = useState(false);

  // 每次生成新二维码，记下当时的绑定时间，用来判断「这次」授权是否完成
  useEffect(() => {
    if (state.qr) {
      startedWith.current = boundAt;
      setExpired(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.qr]);

  const done = state.qr !== undefined && startedWith.current !== undefined && boundAt !== startedWith.current;

  useEffect(() => {
    if (!state.qr || !state.expiresAt || done) return;
    const until = new Date(state.expiresAt).getTime();
    const id = setInterval(() => {
      if (Date.now() > until) {
        setExpired(true);
        clearInterval(id);
        return;
      }
      router.refresh();
    }, 4000);
    return () => clearInterval(id);
  }, [state.qr, state.expiresAt, done, router]);

  if (done) {
    return <p className="form-msg" role="status">✓ 绑定成功，买家付的钱会直接进这个支付宝。</p>;
  }

  return (
    <div className="bind-panel">
      {state.qr && !expired ? (
        <div className="bind-qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={state.qr} width={220} height={220} alt="支付宝授权二维码" />
          <div className="bind-qr-text">
            <h4>现在用手机支付宝扫这个码</h4>
            <ol>
              <li>打开手机支付宝，用「扫一扫」扫左边的二维码；</li>
              <li>手机上出现授权页面，按提示点确认；</li>
              <li>这里会自己变成「已绑定」，不用刷新页面。</li>
            </ol>
            <p className="bind-meta">
              二维码 {state.expiresAt ? timeFmt.format(new Date(state.expiresAt)) : ""}（北京时间）前有效，只能用一次。
              正在用手机看这个页面、没法扫自己的屏幕？<a href={state.url} target="_blank" rel="noopener noreferrer">直接打开授权页</a>
            </p>
            <span className="bind-wait"><i />正在等你扫码…</span>
          </div>
        </div>
      ) : (
        <form action={action}>
          {expired && <p className="form-msg err" role="alert">二维码过期了，点下面的按钮重新生成一个。</p>}
          <button className={`btn ${boundAt ? "btn-line" : "btn-primary"}`} type="submit" disabled={pending}>
            {pending ? "正在生成…" : boundAt ? "生成新的二维码，重新绑定" : expired ? "重新生成二维码" : "生成二维码"}
          </button>
          {state.error && <p className="form-msg err" role="alert">{state.error}</p>}
        </form>
      )}
    </div>
  );
}

export function UnbindButton() {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return <button type="button" className="btn-danger" onClick={() => setConfirming(true)}>解除绑定</button>;
  }
  return (
    <form action={unbindAction} className="bind-confirm">
      <span>解除后你的网站就不能用 BBpay 收款了，确定吗？</span>
      <button className="btn-danger" type="submit">确定解除</button>
      <button className="btn-quiet" type="button" onClick={() => setConfirming(false)}>取消</button>
    </form>
  );
}
