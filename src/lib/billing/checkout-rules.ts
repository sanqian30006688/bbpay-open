/**
 * 付月费的浏览器 cookie，格式「单号.随机串」（纯函数，方便测试）。
 * 单号会出现在付款页和支付宝账单里，知道单号不等于是付款的人，所以要靠随机串认人；库里只存它的哈希。
 */
import { randomToken, sha256 } from "../merchants/crypto.ts";

export function newCheckoutCookie(outTradeNo: string): { value: string; hash: string } {
  const token = randomToken();
  return { value: `${outTradeNo}.${token}`, hash: sha256(token) };
}

/** 只有单号、没有随机串的一律返回 null。 */
export function readCheckoutCookie(value: string | undefined): { outTradeNo: string; hash: string } | null {
  const [outTradeNo, token, ...rest] = (value ?? "").split(".");
  return outTradeNo && token && rest.length === 0 ? { outTradeNo, hash: sha256(token) } : null;
}
