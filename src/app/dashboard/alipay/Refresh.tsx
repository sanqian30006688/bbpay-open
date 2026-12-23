"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { refreshSignStatusAction } from "./actions";

function Button() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-line btn-sm" type="submit" disabled={pending}>
      {pending ? "正在问支付宝…" : "重新向支付宝查询"}
    </button>
  );
}

/** 「重新向支付宝查询」按钮：在支付宝那边办完手续后点一下，马上看到最新状态。 */
export function RefreshSignStatus() {
  return (
    <form action={refreshSignStatusAction}>
      <Button />
    </form>
  );
}

/**
 * 从别的页面带着 #wap / #page / #qr 进来时（比如首页的「看怎么改」），把那张产品卡片里的详细步骤展开并滚到眼前。
 * 页面内点「看这个怎么开通」、操作指引里点「开通订单码支付 ↓」（#sign-qr）也走这里。
 */
export function HashOpen() {
  useEffect(() => {
    const open = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const el = document.getElementById(id);
      if (!el) return;
      // 目标本身是折叠块（操作指引里的「怎么开通」），或者是一张产品卡片：把详细步骤展开。别的锚点只滚动，不乱展开
      const details = el instanceof HTMLDetailsElement ? el : el.classList.contains("prod") ? el.querySelector("details") : null;
      details?.setAttribute("open", "");
      el.scrollIntoView({ block: "start" });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return null;
}
