"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef } from "react";
import { finishSignupAction, type FinishState } from "@/app/actions/auth";
import { CopyButton } from "@/app/dashboard/CopyButton";

const MAX_TRIES = 20; // 每 3 秒一次，最多等 1 分钟

export function Finish() {
  const [state, run, pending] = useActionState<FinishState>(finishSignupAction, {});
  const tries = useRef(0);

  useEffect(() => {
    if (state.status === "paid" || state.status === "missing") return;
    if (tries.current >= MAX_TRIES) return;
    const t = setTimeout(() => {
      tries.current += 1;
      startTransition(run);
    }, tries.current === 0 ? 0 : 3000);
    return () => clearTimeout(t);
  }, [state, run]);

  if (state.status === "paid") {
    return (
      <div className="applied">
        <div className="big-tick">✓</div>
        <h2>开通成功，欢迎 {state.name}</h2>
        {state.key ? (
          <>
            <p>已经帮你登录，并创建了第一个沙箱 API Key。它只显示这一次，请现在复制，放到你网站服务器的环境变量里。</p>
            <div className="keyreveal" style={{ textAlign: "left" }}>
              <code>{state.key}</code>
              <CopyButton text={state.key} />
            </div>
          </>
        ) : <p>已经帮你登录了。</p>}
        <Link className="btn btn-primary" href="/dashboard/keys" style={{ width: "100%", marginTop: 20 }}>进入后台，看接入示例</Link>
      </div>
    );
  }
  if (state.status === "missing") {
    return (
      <div className="applied">
        <h2>没找到这笔付款</h2>
        <p>请用付款时的同一个浏览器打开，或者直接登录试试。付了款但开通不了的话联系我们，我们手动帮你开通。</p>
        <p className="form-alt"><Link href="/login">去登录</Link> · <Link href="/signup">重新开通</Link></p>
      </div>
    );
  }
  const giveUp = tries.current >= MAX_TRIES && !pending;
  return (
    <div className="applied">
      <div className="spinner-lg" aria-hidden="true" />
      <h2>{giveUp ? "还没收到付款确认" : "正在确认付款…"}</h2>
      <p>
        {giveUp
          ? "如果你已经付款，稍等一会刷新这个页面就好；还没付款的话回到付款页完成付款。"
          : "付款确认后会自动为你开通并登录，通常几秒钟。"}
      </p>
      {giveUp && (
        <button className="btn btn-line" type="button" onClick={() => { tries.current = 0; startTransition(run); }} style={{ marginTop: 12 }}>
          再查一次
        </button>
      )}
    </div>
  );
}
