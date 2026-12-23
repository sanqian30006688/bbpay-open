import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { listApiKeys } from "@/lib/merchants/accounts";
import { getBinding, getSignStatus } from "@/lib/merchants/alipay-auth";
import { maskAlipayUserId } from "@/lib/alipay/auth-link";
import { alipayFor } from "@/lib/alipay/client";
import { PAY_PRODUCTS } from "@/lib/alipay/sign-status-rules";
import { journey } from "@/lib/billing/onboarding";
import { bjToday } from "@/lib/admin/access";
import { listEpayAccounts } from "@/lib/epay/store";
import { getOrderStore } from "@/lib/orders/store";
import { summarize } from "@/lib/orders/stats";
import { JourneyCard } from "./Journey";
import { Trust } from "./guide";
import { Overview } from "./Overview";
import { OrdersTable } from "./OrdersTable";

const isPaid = (s: string) => s === "TRADE_SUCCESS" || s === "TRADE_FINISHED";

/**
 * 商户后台首页 /dashboard。
 * 还没走完开通流程的商户：只看到「现在该做哪一步」；已经在收款的商户：看到收款统计和最近订单。
 */
export default async function DashboardPage() {
  const m = await requireMerchant();
  const liveOn = alipayFor("live") !== null;
  const [orders, keys, binding, sign, epay] = await Promise.all([
    getOrderStore().listByMerchant(m.id, 2000),
    listApiKeys(m.id),
    getBinding(m.id),
    getSignStatus(m.id).catch(() => null),
    listEpayAccounts(m.id).catch(() => []),
  ]);
  const activeKeys = keys.filter((k) => !k.revokedAt);
  // 开了正式收款以后，统计只算真钱；测试订单是假钱，算进去商户会以为真收到了
  const live = orders.filter((o) => o.mode === "live");
  const counted = liveOn ? live : orders;
  const testCount = liveOn ? orders.length - live.length : 0;
  const summary = summarize(counted);

  const j = journey({
    trial: m.trial,
    bound: binding !== null,
    signItems: sign?.items ?? null,
    connected: activeKeys.some((k) => k.prefix.startsWith("bbp_live_")) || epay.some((a) => a.mode === "live") || live.length > 0,
    livePaid: live.filter((o) => isPaid(o.status)).length,
  });
  // 「收款状态」里的两行：月费、网站是怎么接进来的
  const fee = m.trial ? { text: "免费体验，还没付", tone: "info" as const }
    : m.paidUntil === null ? { text: "长期有效", tone: "ok" as const }
    : m.paidUntil < bjToday() ? { text: `${m.paidUntil} 已到期，去续费`, tone: "warn" as const }
    : { text: `已付到 ${m.paidUntil}`, tone: "ok" as const };
  const ways = [activeKeys.length > 0 ? `API 密钥 ${activeKeys.length} 个` : null, epay.length > 0 ? "易支付" : null].filter((w): w is string => w !== null);
  // 只配了沙箱的环境没有「正式收款」这回事，不显示开通进度
  const guiding = liveOn && j.current !== null;
  const hasMoney = counted.some((o) => isPaid(o.status));
  const anchor = (name: string) => `/dashboard/alipay#${PAY_PRODUCTS.find((p) => p.name === name)?.channel ?? "products"}`;

  return (
    <>
      <Overview
        name={m.name} s={summary} connected={ways.length > 0 ? ways.join(" + ") : live.length > 0 ? "已接入" : null} alipayBound={binding !== null} fee={fee}
        signed={j.signed} guiding={guiding} showStats={!guiding || hasMoney}
        top={guiding ? (
          <>
            <JourneyCard j={j} account={binding?.alipayUserId ? maskAlipayUserId(binding.alipayUserId) : null} productAnchor={anchor} />
            <Trust />
          </>
        ) : undefined}
      />
      {(orders.length > 0 || !guiding) && (
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-h">
            <h3>最近订单</h3>
            {orders.length > 0 && <Link className="btn btn-line btn-sm" href="/dashboard/orders">查看全部</Link>}
          </div>
          {orders.length > 0 ? (
            <OrdersTable orders={orders.slice(0, 8)} errorHelpHref="/dashboard/help#failures" compact />
          ) : (
            <div className="empty">
              还没有订单。买家在你的网站上点了付款，订单就会出现在这里。还没接好网站的话，看 <Link href="/dashboard/connect">怎么接入</Link>。
            </div>
          )}
          {testCount > 0 && <p className="prodtype" style={{ marginTop: 10 }}>带「测试」标记的是测试订单，里面是假钱，不计入上面的收款统计。</p>}
        </div>
      )}
    </>
  );
}
