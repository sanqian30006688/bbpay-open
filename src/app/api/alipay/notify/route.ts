import { parseTradeNotify, verifyNotify } from "@/lib/alipay/notify";
import { classifyMessage, type PlatformMessage } from "@/lib/alipay/messages";
import { refreshByAuthApp, revokeByAuthApp } from "@/lib/merchants/alipay-auth";
import { isTradeStatus, notifyMatchesOrderMode, sameAmount } from "@/lib/alipay/rules";
import { getOrderStore } from "@/lib/orders/store";
import { isBillingTradeNo, isOwnBillingPayment } from "@/lib/billing/rules";
import { getAlipay, getBillingMiniAlipay, separateBillingAlipay } from "@/lib/alipay/client";
import { markBillingPaid } from "@/lib/billing/store";
import { after } from "next/server";
import { onOrderUpdated, retryDue } from "@/lib/webhooks/deliver";
import { sweepAfterResponse } from "@/lib/orders/sync";

/**
 * POST /api/alipay/notify
 * 支付宝异步通知入口，也是 BBpay 第三方应用配置的「应用网关」。
 * 交易通知走下面的订单流程；平台消息（商户取消授权、授权变更）见 handlePlatformMessage。
 *
 * 交易通知：必须返回纯文本 "success"，否则支付宝会按策略重试（最长 24 小时）：
 * 4m / 10m / 10m / 1h / 2h / 6h / 15h，所以通知可能晚到、重复、乱序。
 *
 * 处理顺序（按支付宝文档要求）：
 * 1. 验签 + 核对 app_id，不通过返回 failure
 * 2. 核对 out_trade_no 是我们的订单、total_amount 和下单金额一致，不一致就记日志、不改订单
 * 3. 按 notify_id 去重，按 out_trade_no 更新订单状态（只前进不回退）
 *
 * 4. 订单状态往前走了就推商户 Webhook（payment.succeeded / order.closed，见 lib/webhooks）
 *
 * TODO：TRADE_SUCCESS 后按套餐需要发起分账
 */
export async function POST(req: Request) {
  const form = Object.fromEntries(new URLSearchParams(await req.text()));
  const msg = classifyMessage(form);
  if (msg.kind !== "trade") return handlePlatformMessage(form, msg);

  let notify;
  try {
    notify = parseTradeNotify(form);
  } catch (err) {
    console.error("[alipay notify] 处理失败", err);
    return new Response("failure", { status: 500 });
  }
  if (!notify) {
    console.warn("[alipay notify] 验签失败或 app_id 不匹配");
    return new Response("failure", { status: 400 });
  }

  try {
    const store = getOrderStore();
    // BBpay 自己的月费订单（SUB 开头）：付款成功就开通 / 续费
    if (isBillingTradeNo(notify.outTradeNo)) {
      const own = isOwnBillingPayment(notify, {
        mainAppId: getAlipay().config.appId, billingAppId: separateBillingAlipay()?.config.appId,
        miniAppId: getBillingMiniAlipay()?.config.appId,
      });
      if (!own) {
        console.warn("[alipay notify] SUB 订单号但不是 BBpay 自己收的款，忽略", notify.outTradeNo, notify.appId, notify.authAppId);
        return new Response("success");
      }
      const fresh = await store.recordNotify(notify.notifyId, notify.outTradeNo, form);
      if (fresh && (notify.tradeStatus === "TRADE_SUCCESS" || notify.tradeStatus === "TRADE_FINISHED")) {
        await markBillingPaid(notify.outTradeNo, { tradeNo: notify.tradeNo, amount: notify.totalAmount, paidAt: notify.gmtPayment });
      }
      return new Response("success");
    }
    const order = await store.get(notify.outTradeNo);
    // 下面两种情况都回 success：重试也不会变好，回 failure 只会让支付宝白白重试 24 小时
    if (!order) {
      console.warn("[alipay notify] 未知订单", notify.outTradeNo, notify.tradeStatus);
      return new Response("success");
    }
    if (!sameAmount(order.amount, notify.totalAmount)) {
      console.error("[alipay notify] 金额不一致，忽略", notify.outTradeNo, order.amount, notify.totalAmount);
      return new Response("success");
    }
    // 正式订单只认正式应用的通知，沙箱订单只认沙箱应用的通知
    if (!notifyMatchesOrderMode(order.mode, notify.env)) {
      console.error("[alipay notify] 通知来自的环境和订单不一致，忽略", notify.outTradeNo, order.mode, notify.env, notify.appId);
      return new Response("success");
    }

    const fresh = await store.recordNotify(notify.notifyId, notify.outTradeNo, form);
    if (fresh && isTradeStatus(notify.tradeStatus)) {
      const result = await store.applyTradeUpdate({
        outTradeNo: notify.outTradeNo,
        status: notify.tradeStatus,
        tradeNo: notify.tradeNo,
        buyerLogonId: notify.buyerLogonId,
        paidAt: notify.gmtPayment,
      });
      console.info("[alipay notify]", notify.outTradeNo, notify.tradeStatus, "→ 订单状态", result?.order.status);
      // 状态真的变了才推给商户；响应支付宝之后再做，不拖慢响应
      if (result?.changed) after(() => onOrderUpdated(result.order, result.previousStatus));
    } else {
      console.info("[alipay notify] 重复通知或无需处理", notify.notifyId, notify.tradeStatus);
    }
    after(() => retryDue(10)); // 顺手补发到期要重试的 Webhook
    sweepAfterResponse(3); // 顺手补查几个通知可能丢了的待付款订单
    return new Response("success");
  } catch (err) {
    // 数据库出错：回 failure，让支付宝稍后重试
    console.error("[alipay notify] 写库失败", err);
    return new Response("failure", { status: 500 });
  }
}

/**
 * 应用网关收到的平台消息。处理都是幂等的（删除 / 覆盖 token），重复投递没关系。
 * 不认识的消息也回 success，否则支付宝会重试 25 小时。
 */
async function handlePlatformMessage(form: Record<string, string>, msg: Exclude<PlatformMessage, { kind: "trade" }>) {
  try {
    if (!verifyNotify(form)) {
      console.warn("[alipay gateway] 验签失败或 app_id 不匹配", form.msg_method || form.notify_type);
      return new Response("failure", { status: 400 });
    }
    if (msg.kind === "auth_cancelled") {
      const ids = await revokeByAuthApp(msg.authAppId, msg.appAuthToken);
      console.info("[alipay gateway] 商户在支付宝取消授权", msg.authAppId, ids.length ? `→ 已解绑商户 ${ids.join(",")}` : "（没有对应绑定）");
    } else if (msg.kind === "auth_changed") {
      const ids = await refreshByAuthApp(msg.authAppId, msg);
      console.info("[alipay gateway] 授权变更", msg.authAppId, ids.length ? `→ 已更新商户 ${ids.join(",")} 的 token` : "（没有对应绑定，忽略）");
    } else {
      console.info("[alipay gateway] 暂不处理的消息", msg.method, form.notify_id);
    }
    return new Response("success");
  } catch (err) {
    console.error("[alipay gateway] 处理失败", err);
    return new Response("failure", { status: 500 });
  }
}
