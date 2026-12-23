"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { pollCheckoutAction, type PollState } from "../../actions";

const EVERY_MS = 3000;
const MAX_TRIES = 600; // 30 分钟，和订单有效期一致

/** 每 3 秒查一次付款结果，付完跳到开通结果页 / 账号页。 */
export function Poller() {
  const [state, run] = useActionState<PollState>(pollCheckoutAction, {});
  const tries = useRef(0);
  const router = useRouter();

  useEffect(() => {
    if (state.status === "paid" && state.next) {
      router.replace(state.next);
      return;
    }
    if (state.status === "missing" || tries.current >= MAX_TRIES) return;
    const t = setTimeout(() => {
      tries.current += 1;
      startTransition(run);
    }, EVERY_MS);
    return () => clearTimeout(t);
  }, [state, run, router]);

  return (
    <p className="mini-wait" aria-live="polite">
      {state.status === "paid" ? "付款成功，正在跳转…" : <><span className="spinner" aria-hidden="true" /> 等待付款…</>}
    </p>
  );
}
