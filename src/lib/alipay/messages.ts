/**
 * 支付宝推到「应用网关」的平台消息（From 蚂蚁消息），和交易异步通知共用 /api/alipay/notify。
 * 这里只做纯解析（不验签、不碰数据库），方便单测；验签在路由里做。
 *
 * 消息接口名优先取 msg_method，没有再取 notify_type（文档：common/02km9j）。
 * 业务参数在 biz_content（JSON 字符串）里。
 */

export type PlatformMessage =
  /** 商户在支付宝里取消了对 BBpay 的授权（alipay.open.auth.appauth.cancelled） */
  | { kind: "auth_cancelled"; notifyId: string; authAppId: string; appAuthToken?: string }
  /** 授权发生变更 / 重新授权（notify_type=open_app_auth_notify, status=execute_auth） */
  | { kind: "auth_changed"; notifyId: string; authAppId: string; appAuthToken: string; appRefreshToken?: string; userId?: string }
  /** 交易状态通知（电脑网站支付等，参数平铺在一级） */
  | { kind: "trade" }
  /** 其它没订阅或暂不处理的消息：回 success 让支付宝别重试 */
  | { kind: "other"; method: string };

export const AUTH_CANCELLED = "alipay.open.auth.appauth.cancelled";

function parseJson(s: string | undefined): Record<string, unknown> | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

/** 判断一条已验签的通知是什么消息。字段缺失时归为 other，不抛错。 */
export function classifyMessage(form: Record<string, string>): PlatformMessage {
  const method = form.msg_method || form.notify_type || "";
  const notifyId = form.notify_id ?? "";

  if (method === AUTH_CANCELLED) {
    const biz = parseJson(form.biz_content);
    const authAppId = str(biz?.auth_app_id);
    if (authAppId) return { kind: "auth_cancelled", notifyId, authAppId, appAuthToken: str(biz?.app_auth_token) };
    return { kind: "other", method };
  }

  if (method === "open_app_auth_notify") {
    const biz = parseJson(form.biz_content);
    const detail = (biz?.detail ?? null) as Record<string, unknown> | null;
    const authAppId = str(detail?.auth_app_id) ?? str(form.auth_app_id);
    const appAuthToken = str(detail?.app_auth_token);
    if (authAppId && appAuthToken) {
      return {
        kind: "auth_changed", notifyId, authAppId, appAuthToken,
        appRefreshToken: str(detail?.app_refresh_token), userId: str(detail?.user_id),
      };
    }
    return { kind: "other", method };
  }

  // 交易通知：notify_type=trade_status_sync，带 out_trade_no
  if (form.out_trade_no && (method === "trade_status_sync" || !method)) return { kind: "trade" };

  return { kind: "other", method: method || "unknown" };
}
