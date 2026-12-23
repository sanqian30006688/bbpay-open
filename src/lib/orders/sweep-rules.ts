/**
 * 补查待付款订单的规则（纯函数，方便单测）。
 *
 * 支付宝的异步通知偶尔会丢（网络抖动、我们这边部署时正好在重启）。买家其实付了钱，订单却一直「待付款」，
 * 商户也收不到通知。所以定期把一段时间内还没结果的订单拿去向支付宝查一次。
 * - 刚下的单先不查：收银台 15 分钟有效，买家可能还在付，查了也只是 WAIT_BUYER_PAY。
 * - 太老的单不查：支付宝那边早就关了，没必要再查。
 * - 同一个单隔一阵子才再查一次，避免每次顺手补查都打到同几个单上。
 */

/** 下单后至少过多久才补查（分钟） */
export const SWEEP_MIN_AGE_MIN = 20;
/** 只补查这么多小时以内下的单 */
export const SWEEP_MAX_AGE_H = 48;
/** 同一个单两次补查至少隔多久（分钟） */
export const SWEEP_RECHECK_MIN = 60;

export function isSweepDue(
  o: { status: string; createdAt: string; lastSyncedAt?: string | null },
  now: number,
): boolean {
  if (o.status !== "WAIT_BUYER_PAY") return false;
  const age = now - Date.parse(o.createdAt);
  if (!(age >= SWEEP_MIN_AGE_MIN * 60_000 && age <= SWEEP_MAX_AGE_H * 3600_000)) return false;
  if (!o.lastSyncedAt) return true;
  return now - Date.parse(o.lastSyncedAt) >= SWEEP_RECHECK_MIN * 60_000;
}
