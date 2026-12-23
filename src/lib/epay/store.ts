import "server-only";
import { requireSql } from "@/lib/db";
import type { PayMode } from "@/lib/alipay/config";
import { randomToken } from "@/lib/merchants/crypto";
import { isEpayChannel, newEpayKey, newEpayPid, type EpayChannel } from "./rules";

/** 商户的易支付兼容凭证：每个商户沙箱、正式各一套。 */
export interface EpayAccount {
  pid: string;
  merchantId: string;
  mode: PayMode;
  /** MD5 签名密钥（协议要求明文参与签名，所以存明文） */
  secret: string;
  channel: EpayChannel;
  createdAt: string;
  lastUsedAt: string | null;
}

type AccountRow = {
  pid: string; merchant_id: string; mode: PayMode; secret: string; channel: string; created_at: Date; last_used_at: Date | null;
};

const fromAccount = (r: AccountRow): EpayAccount => ({
  pid: r.pid, merchantId: r.merchant_id, mode: r.mode, secret: r.secret,
  channel: isEpayChannel(r.channel) ? r.channel : "qr",
  createdAt: r.created_at.toISOString(), lastUsedAt: r.last_used_at?.toISOString() ?? null,
});

export async function listEpayAccounts(merchantId: string): Promise<EpayAccount[]> {
  const sql = await requireSql();
  const rows = await sql<AccountRow[]>`select * from epay_accounts where merchant_id = ${merchantId} order by mode`;
  return rows.map(fromAccount);
}

/** 按 pid 找凭证（停用、未开通的商户不算）。 */
export async function epayAccountByPid(pid: string): Promise<EpayAccount | null> {
  const sql = await requireSql();
  const rows = await sql<AccountRow[]>`
    select a.* from epay_accounts a join merchants m on m.id = a.merchant_id
    where a.pid = ${pid} and m.disabled_at is null and m.activated_at is not null`;
  return rows[0] ? fromAccount(rows[0]) : null;
}

export async function touchEpayAccount(pid: string): Promise<void> {
  const sql = await requireSql();
  await sql`update epay_accounts set last_used_at = now() where pid = ${pid}`;
}

/** 开通（已经有了就原样返回）。pid 撞号时换一个重试。 */
export async function enableEpay(merchantId: string, mode: PayMode): Promise<EpayAccount> {
  const sql = await requireSql();
  for (let i = 0; i < 5; i++) {
    const rows = await sql<AccountRow[]>`
      insert into epay_accounts (pid, merchant_id, mode, secret)
      values (${newEpayPid()}, ${merchantId}, ${mode}, ${newEpayKey()})
      on conflict do nothing
      returning *`;
    if (rows[0]) return fromAccount(rows[0]);
    const existing = await sql<AccountRow[]>`select * from epay_accounts where merchant_id = ${merchantId} and mode = ${mode}`;
    if (existing[0]) return fromAccount(existing[0]);
  }
  throw new Error("生成商户 ID 失败，请重试");
}

/** 重置密钥：旧密钥立即失效，pid 不变。 */
export async function resetEpaySecret(merchantId: string, mode: PayMode): Promise<void> {
  const sql = await requireSql();
  await sql`update epay_accounts set secret = ${newEpayKey()} where merchant_id = ${merchantId} and mode = ${mode}`;
}

export async function setEpayChannel(merchantId: string, mode: PayMode, channel: EpayChannel): Promise<void> {
  const sql = await requireSql();
  await sql`update epay_accounts set channel = ${channel} where merchant_id = ${merchantId} and mode = ${mode}`;
}

export async function disableEpay(merchantId: string, mode: PayMode): Promise<void> {
  const sql = await requireSql();
  await sql`delete from epay_accounts where merchant_id = ${merchantId} and mode = ${mode}`;
}

// ---------- 订单附加信息 ----------

/** 易支付协议下的单要额外记住的东西（回调原样带回 name / type / param；收银页用 pay_url / qr_code）。 */
export interface EpayOrder {
  outTradeNo: string;
  pid: string;
  payType: string;
  name: string;
  returnUrl: string | null;
  param: string | null;
  payUrl: string | null;
  qrCode: string | null;
  /** 收银页链接里的随机串：只有拿到下单结果的人能打开收银页 */
  cashierToken: string;
}

type OrderRow = {
  out_trade_no: string; pid: string; pay_type: string; name: string; return_url: string | null; param: string | null;
  pay_url: string | null; qr_code: string | null; cashier_token: string;
};

const fromOrder = (r: OrderRow): EpayOrder => ({
  outTradeNo: r.out_trade_no, pid: r.pid, payType: r.pay_type, name: r.name, returnUrl: r.return_url, param: r.param,
  payUrl: r.pay_url, qrCode: r.qr_code, cashierToken: r.cashier_token,
});

/** 新的收银页令牌（要在下单前生成：网站支付的跳回地址里就带着它）。 */
export function newCashierToken(): string {
  return randomToken(18);
}

/** 记下 / 更新（同一个单号重复提交时以最后一次为准，旧的收银页链接随之失效）。 */
export async function saveEpayOrder(o: EpayOrder): Promise<EpayOrder> {
  const sql = await requireSql();
  const rows = await sql<OrderRow[]>`
    insert into epay_orders (out_trade_no, pid, pay_type, name, return_url, param, pay_url, qr_code, cashier_token)
    values (${o.outTradeNo}, ${o.pid}, ${o.payType}, ${o.name}, ${o.returnUrl}, ${o.param}, ${o.payUrl}, ${o.qrCode}, ${o.cashierToken})
    on conflict (out_trade_no) do update set
      pid = excluded.pid, pay_type = excluded.pay_type, name = excluded.name, return_url = excluded.return_url,
      param = excluded.param, pay_url = excluded.pay_url, qr_code = excluded.qr_code,
      cashier_token = excluded.cashier_token, updated_at = now()
    returning *`;
  return fromOrder(rows[0]);
}

export async function getEpayOrder(outTradeNo: string): Promise<EpayOrder | null> {
  const sql = await requireSql();
  const rows = await sql<OrderRow[]>`select * from epay_orders where out_trade_no = ${outTradeNo}`;
  return rows[0] ? fromOrder(rows[0]) : null;
}

export async function epayOrderByToken(token: string): Promise<EpayOrder | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const sql = await requireSql();
  const rows = await sql<OrderRow[]>`select * from epay_orders where cashier_token = ${token}`;
  return rows[0] ? fromOrder(rows[0]) : null;
}
