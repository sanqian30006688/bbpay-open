import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { listApiKeys } from "@/lib/merchants/accounts";
import { getBinding, getSignStatus } from "@/lib/merchants/alipay-auth";
import { noneSigned } from "@/lib/alipay/sign-status-rules";
import { CreateKey, RevokeKey } from "./CreateKey";
import { alipayFor } from "@/lib/alipay/client";
import { More } from "../guide";
import { PUBLIC_SITE_URL } from "@/lib/public-url";

export const metadata: Metadata = { title: "API 密钥 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

/** API 密钥 /dashboard/keys：两种密钥是什么、创建、作废，和一段给开发者的接入示例。 */
export default async function KeysPage() {
  const m = await requireMerchant();
  const testOn = alipayFor("test") !== null;
  const liveOn = alipayFor("live") !== null;
  const [keys, binding, sign] = await Promise.all([
    listApiKeys(m.id),
    liveOn ? getBinding(m.id) : Promise.resolve(null),
    liveOn ? getSignStatus(m.id).catch(() => null) : Promise.resolve(null),
  ]);
  // 正式密钥现在还收不了款的原因：按开通顺序，只说最靠前的那一个
  let liveNote: ReactNode = null;
  if (liveOn) {
    if (!binding) liveNote = <>你还没绑定支付宝。现在建正式密钥也可以，但要先到 <Link href="/dashboard/alipay">收款账户</Link> 绑定，才能用它收款。</>;
    else if (noneSigned(sign?.items)) liveNote = <>你的支付宝还没开通收款产品。现在建正式密钥也可以，但要等 <Link href="/dashboard/alipay#products">支付宝那边开通好</Link>，才能用它收款。</>;
    else if (m.trial) liveNote = <>你还在免费体验，没付过月费。现在建正式密钥也可以，但要先到 <Link href="/dashboard/account">账号与续费</Link> 付第一个月，才能用它收款。</>;
  }
  const base = PUBLIC_SITE_URL;
  const sample = `curl -X POST ${base}/api/vibe/orders \\
  -H "Authorization: Bearer <你的 API Key>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "out_trade_no": "ORDER-10001",
    "amount": "29.90",
    "subject": "AI 简历润色 · 10 次卡",
    "channel": "wap"
  }'
# 返回 pay_url，把买家跳转过去付款。
# 查单：curl ${base}/api/vibe/orders/ORDER-10001 -H "Authorization: Bearer <你的 API Key>"`;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>API 密钥</h1>
          <div className="sub">
            密钥是你的网站找 BBpay 收款时用的通行证，相当于密码。把它交给你的网站（或者帮你做网站的人、AI）。
            不知道填在哪？先看 <Link href="/dashboard/connect" style={{ color: "var(--accent)" }}>怎么接入</Link>。
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-h"><h3>创建密钥</h3><span className="prodtype">用易支付接入的不需要密钥</span></div>
        <CreateKey test={testOn} live={liveOn} liveNote={liveNote} />
        {!liveOn && <p className="prodtype" style={{ marginTop: 10 }}>正式收款开通后，这里可以创建正式密钥，接口不变。</p>}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>我的密钥</h3></div>
        {keys.length === 0 ? (
          <div className="empty">还没有密钥。在上面点「创建测试密钥」先建一个。</div>
        ) : (
          <div className="tbl-wrap">
            <table>
              <thead><tr><th>密钥</th><th>类型</th><th>创建时间</th><th>最后使用</th><th>状态</th><th></th></tr></thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id}>
                    <td><span className="mono">{k.prefix}…</span></td>
                    <td>{k.prefix.startsWith("bbp_live_") ? <span className="chip ok">正式</span> : <span className="chip info">测试</span>}</td>
                    <td className="num">{fmt.format(new Date(k.createdAt))}</td>
                    <td className="num">{k.lastUsedAt ? fmt.format(new Date(k.lastUsedAt)) : "还没用过"}</td>
                    <td>{k.revokedAt ? <span className="chip bad">已作废</span> : <span className="chip ok">可用</span>}</td>
                    <td className="amt">
                      {!k.revokedAt && <RevokeKey id={k.id} live={k.prefix.startsWith("bbp_live_")} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="prodtype" style={{ marginTop: 10 }}>
          这里只显示密钥的开头几位，完整的密钥只在创建时显示一次。密钥泄露了就点「作废」，再建一个新的换上。
        </p>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <More title="给开发者：接口示例（下单 → 跳转付款 → 查单）">
          <pre className="codeblock">{sample}</pre>
          <p className="prodtype">完整接口见 <Link href="/docs" target="_blank" style={{ color: "var(--accent)" }}>开发文档</Link>。</p>
        </More>
      </div>
    </>
  );
}
