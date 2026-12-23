import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/session";
import { pingDatabase, recentNotifies } from "@/lib/admin/queries";
import { pingAlipay } from "@/lib/admin/alipay-health";
import { readAlipayConfig } from "@/lib/alipay/config";
import { alipayFor, separateBillingAlipay } from "@/lib/alipay/client";
import { parseAdminEmails } from "@/lib/admin/access";
import { fmtDateTime } from "../format";

export const metadata: Metadata = { title: "系统状态 · 平台总后台" };

const STATUS_LABEL: Record<string, [string, string]> = {
  WAIT_BUYER_PAY: ["warn", "待付款"],
  TRADE_SUCCESS: ["ok", "已付款"],
  TRADE_FINISHED: ["ok", "已完成"],
  TRADE_CLOSED: ["bad", "已关闭"],
};

/** 系统状态 /admin/system：支付宝和数据库连通性、配置概况、最近的支付宝异步通知。 */
export default async function SystemPage() {
  await requireAdmin();
  const cfg = readAlipayConfig();
  const billing = cfg ? separateBillingAlipay() : null;
  // 正式收款应用（bbp_live_ Key 用）：ALIPAY_LIVE_*，或者主应用本身就是正式环境
  const live = alipayFor("live");
  const liveSeparate = live && cfg?.env !== "production" ? live : null;
  const [alipay, billingPing, livePing, db, notifies] = await Promise.all([
    pingAlipay(), billing ? pingAlipay(billing) : Promise.resolve(null),
    liveSeparate ? pingAlipay(liveSeparate) : Promise.resolve(null), pingDatabase(), recentNotifies(50),
  ]);
  const mask = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;
  // 只显示配置是否齐全和非敏感信息，密钥一律不显示
  const appId = cfg?.appId ? `${cfg.appId.slice(0, 4)}…${cfg.appId.slice(-4)}` : "—";
  const rows: [string, React.ReactNode][] = [
    ["支付宝接口", <Health key="a" ok={alipay.ok} text={`${alipay.detail}${alipay.ms ? ` · ${alipay.ms}ms` : ""}`} />],
    ["数据库", <Health key="d" ok={db.ok} text={db.ok ? `正常 · ${db.ms}ms` : db.error ?? "连不上"} />],
    ["支付宝环境", <span key="e" className={`chip ${cfg?.env === "production" ? "ok" : "warn"}`}>{cfg?.env === "production" ? "正式" : "沙箱"}</span>],
    ["应用 APPID", <span key="i" className="mono">{appId}</span>],
    ["异步通知地址", <span key="n" className="mono">{cfg?.notifyUrl ?? "—"}</span>],
    ["正式收款应用", liveSeparate && livePing
      ? <Health key="l" ok={livePing.ok} text={`${mask(liveSeparate.config.appId)} · ${livePing.detail}${livePing.ms ? ` · ${livePing.ms}ms` : ""}`} />
      : <span key="l" className={`chip ${live ? "ok" : "warn"}`}>{live ? "就是上面的应用" : "未配置 ALIPAY_LIVE_*：只能用测试 Key"}</span>],
    ["月费收款应用", billing && billingPing
      ? <Health key="b" ok={billingPing.ok} text={`${mask(billing.config.appId)} · ${billingPing.detail}`} />
      : <span key="b" className={`chip ${cfg?.env === "production" ? "bad" : "info"}`}>{cfg?.env === "production" ? "未配置 BILLING_ALIPAY_*：第三方应用不能给自己收月费" : "沿用上面的应用"}</span>],
    ["分账收款账号", <span key="r" className="mono">{cfg?.royaltyUserId ? "已配置" : "未配置（沙箱用买家账号代替）"}</span>],
    ["管理员", <span key="m" className="mono">{parseAdminEmails(process.env.ADMIN_EMAILS).length} 个</span>],
    ["部署", <span key="v" className="mono">{process.env.VERCEL_REGION ?? "本地"} · {(process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 7)}</span>],
  ];

  return (
    <>
      <div className="topbar">
        <div>
          <h1>系统状态</h1>
          <div className="sub">每次打开页面实时检测。</div>
        </div>
      </div>
      <div className="grid2">
        <div className="panel">
          <div className="panel-h"><h3>最近的支付宝异步通知</h3><span className="prodtype">最近 50 条</span></div>
          {notifies.length === 0 ? <div className="empty">还没收到过通知。</div> : (
            <div className="tbl-wrap">
              <table style={{ minWidth: 520 }}>
                <thead><tr><th>收到时间</th><th>订单号</th><th>状态</th><th className="amt">金额</th></tr></thead>
                <tbody>
                  {notifies.map((n) => {
                    const [cls, label] = STATUS_LABEL[n.tradeStatus ?? ""] ?? ["info", n.tradeStatus ?? "—"];
                    return (
                      <tr key={n.notifyId}>
                        <td className="num">{fmtDateTime.format(new Date(n.receivedAt))}</td>
                        <td><span className="mono">{n.outTradeNo}</span></td>
                        <td><span className={`chip ${cls}`}>{label}</span></td>
                        <td className="amt">{n.totalAmount ? `¥${n.totalAmount}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="panel">
          <div className="panel-h"><h3>连接和配置</h3></div>
          <div className="auth" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
            {rows.map(([k, v]) => <div key={k}><span>{k}</span>{v}</div>)}
          </div>
        </div>
      </div>
    </>
  );
}

function Health({ ok, text }: { ok: boolean; text: string }) {
  return <span className={`chip ${ok ? "ok" : "bad"}`} title={text} style={{ whiteSpace: "normal", textAlign: "right" }}>{ok ? "✓ " : "✕ "}{text}</span>;
}
