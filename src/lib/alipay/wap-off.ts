/**
 * 手机网站支付临时停用：签约账号的「手机网站支付」被支付宝限额（例如 30 天试用到期、额度变成 0）时，
 * 手机上的订单改走电脑网站支付收银台（手机上可以登录支付宝账户付款或扫码），先保证能收钱。
 *
 * 环境变量 ALIPAY_WAP_OFF：逗号分隔，
 * - billing：BBpay 自己的月费；
 * - m_xxx：商户 ID（这个商户的 channel=wap 订单改走电脑网站支付）。
 * 支付宝那边恢复额度后删掉这个变量即可。
 */
export function wapOffList(env: Record<string, string | undefined>): Set<string> {
  return new Set((env.ALIPAY_WAP_OFF ?? "").split(",").map((s) => s.trim()).filter(Boolean));
}

/** 手机网站支付被停用时把 wap 换成 page，其它下单方式原样返回。 */
export function effectiveChannel<C extends string>(channel: C, key: string | null, env: Record<string, string | undefined>): C | "page" {
  if (channel !== "wap" || !key) return channel;
  return wapOffList(env).has(key) ? "page" : channel;
}
