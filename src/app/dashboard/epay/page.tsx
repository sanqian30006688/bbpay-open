import type { Metadata } from "next";
import Link from "next/link";
import { alipayFor } from "@/lib/alipay/client";
import type { PayMode } from "@/lib/alipay/config";
import { listEpayAccounts, type EpayAccount } from "@/lib/epay/store";
import { getBinding, getSignStatus } from "@/lib/merchants/alipay-auth";
import { channelBlocked, noneSigned, type ProductSignStatus } from "@/lib/alipay/sign-status-rules";
import { requireMerchant } from "@/lib/merchants/session";
import { siteUrl } from "@/lib/site";
import { CopyButton } from "../CopyButton";
import { SecretBox } from "../webhook/WebhookForms";
import { More } from "../guide";
import { disableEpayAction, enableEpayAction, resetEpaySecretAction, setEpayChannelAction } from "./actions";

export const metadata: Metadata = { title: "易支付 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

/**
 * 易支付兼容 /dashboard/epay：给 new-api、sub2api、独角数卡这类内置「易支付」充值的系统用。
 * 开通后拿到网关地址 + 商户 ID + 密钥，填进系统的易支付配置即可，不用写代码。
 * 页面按「三步接好」写；选的收款产品在支付宝那边没开通时会提醒。
 */
export default async function EpayPage() {
  const m = await requireMerchant();
  const [accounts, binding, sign, site] = await Promise.all([
    listEpayAccounts(m.id), getBinding(m.id), getSignStatus(m.id).catch(() => null), siteUrl(),
  ]);
  const items = sign?.items ?? null;
  const gateway = `${site}/epay`;
  const modes: PayMode[] = ["live", "test"];

  return (
    <>
      <div className="topbar">
        <div>
          <h1>易支付（免代码接入）</h1>
          <div className="sub">
            new-api、sub2api、独角数卡这类系统自带「易支付」充值。把这一页的 3 个值填进去，就能用 BBpay 收支付宝，不用改代码。
            钱照样直接进你自己的支付宝，BBpay 不经手。
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-h"><h3>三步接好</h3><Link className="btn btn-line btn-sm" href="/guide/epay" target="_blank">详细教程 ↗</Link></div>
        <ol className="g-steps">
          <li><b>在下面点「开通」，拿到 3 个值</b><span>网关地址、商户 ID、商户密钥。要真的收钱就开「正式收款」；只想先试试就开「测试」。</span></li>
          <li><b>打开你那个系统的管理后台，找到支付设置里的「易支付」，把 3 个值粘贴进去，保存</b><span>每个系统填在哪一格，看下面的「填到哪里」。</span></li>
          <li><b>在你的网站上发起一笔充值</b><span>能跳到支付宝的付款页面，就接好了。正式收款试付时要用另一个支付宝账号，支付宝不允许自己付给自己。</span></li>
        </ol>
      </div>

      {!binding ? (
        <div className="notice info" style={{ marginTop: 16 }}>
          <b>正式收款还差一步：</b>先到 <Link href="/dashboard/alipay">收款账户</Link> 绑定你的支付宝。现在可以先开通「测试」走一遍流程。
        </div>
      ) : noneSigned(items) ? (
        <div className="notice info" style={{ marginTop: 16 }}>
          <b>正式收款还差一步：</b>你的支付宝还没开通收款产品，买家会付不了款。先到 <Link href="/dashboard/alipay#products">收款账户</Link> 向支付宝申请开通。
        </div>
      ) : m.trial ? (
        <div className="notice info" style={{ marginTop: 16 }}>
          <b>正式收款还差一步：</b>到 <Link href="/dashboard/account">账号与续费</Link> 付第一个月月费。没付之前，正式收款的下单会被拒绝。
        </div>
      ) : null}

      <div className="grid2" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))" }}>
        {modes.map((mode) => (
          <ModePanel key={mode} mode={mode} account={accounts.find((a) => a.mode === mode) ?? null} gateway={gateway} available={alipayFor(mode) !== null} items={items} />
        ))}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-h"><h3>填到哪里</h3></div>
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>系统</th><th>网关 / 支付地址</th><th>商户 ID</th><th>密钥</th></tr></thead>
            <tbody>
              <tr><td>new-api</td><td><span className="mono">{gateway}</span></td><td>易支付商户 ID</td><td>易支付商户密钥</td></tr>
              <tr><td>sub2api</td><td><span className="mono">{gateway}</span>（apiBase）</td><td>pid</td><td>pkey</td></tr>
              <tr>
                <td>独角数卡、V2Board 等</td>
                <td><span className="mono">{gateway}/</span> 或 <span className="mono">{gateway}/submit.php</span></td>
                <td>商户 ID / PID</td><td>商户密钥 / KEY</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="prodtype" style={{ marginTop: 10 }}>
          new-api 的「服务器地址」要是 https 公网地址（它用来拼回调地址）。系统会自己补 submit.php 的，填不带 submit.php 的那个。
          先用测试的 3 个值走一遍，再换成正式的。
        </p>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <More title="给开发者：协议规则">
          <div className="auth" style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
            <div><span>支付方式</span><span>只支持支付宝（type=alipay）；微信、QQ 钱包会被拒绝</span></div>
            <div><span>接口</span><span className="mono">submit.php · mapi.php · api.php（act=order / query）</span></div>
            <div><span>签名</span><span>易支付通用 MD5 签名，和你系统里的插件一致</span></div>
            <div><span>到账通知</span><span>付款成功后 GET 你的 notify_url（必须 https），回 success 才算送达，否则 1分 · 5分 · 30分 · 2时 … 重试</span></div>
            <div><span>通知记录</span><span>在 <Link href="/dashboard/webhook">到账通知</Link> 页的推送记录里，可以手动重发</span></div>
            <div><span>退款</span><span>暂不支持 api.php 退款，请用 <Link href="/docs">退款接口</Link></span></div>
          </div>
        </More>
      </div>
    </>
  );
}

/** 选的收款产品在支付宝那边没开通时，提醒一句（只对正式收款有意义）。 */
function channelWarning(channel: string, items: ProductSignStatus[] | null): string | null {
  if (!items) return null;
  if (channel === "qr") return channelBlocked(items, "qr") ? "你选的是「订单码支付」，但支付宝那边还没开通它，买家会付不了款。" : null;
  const wap = channelBlocked(items, "wap");
  const page = channelBlocked(items, "page");
  if (wap && page) return "你选的是「电脑网站支付 + 手机网站支付」，但支付宝那边这两个都还没开通，买家会付不了款。";
  if (wap) return "支付宝那边还没开通「手机网站支付」，用手机的买家会付不了款。";
  if (page) return "支付宝那边还没开通「电脑网站支付」，用电脑的买家会付不了款。";
  return null;
}

function ModePanel({ mode, account, gateway, available, items }: { mode: PayMode; account: EpayAccount | null; gateway: string; available: boolean; items: ProductSignStatus[] | null }) {
  const live = mode === "live";
  const title = live ? "正式收款（真钱）" : "测试（假钱，练手用）";
  const warn = live && account ? channelWarning(account.channel, items) : null;
  return (
    <div className="panel">
      <div className="panel-h">
        <h3>{title}</h3>
        {account ? <span className="chip ok">已开通</span> : <span className={`chip ${live ? "warn" : "info"}`}>未开通</span>}
      </div>
      {!account ? (
        available ? (
          <form action={enableEpayAction}>
            <input type="hidden" name="mode" value={mode} />
            <p className="sub" style={{ marginTop: 0 }}>
              {live ? "真实收款，钱直接进你的支付宝。" : "走支付宝的测试环境，里面是假钱。拿真的支付宝付不了测试订单，能跳到测试收银台就说明接对了。"}
            </p>
            <button className={`btn ${live ? "btn-primary" : "btn-line"} btn-sm`} type="submit" style={{ marginTop: 14 }}>开通，生成 3 个值</button>
          </form>
        ) : (
          <p className="sub" style={{ marginTop: 0 }}>{live ? "正式收款还没有开通。" : "测试环境没有开启。"}</p>
        )
      ) : (
        <>
          <div className="hook-row">
            <span className="prodtype">① 网关地址</span>
            <div className="secret"><code>{gateway}</code><CopyButton text={gateway} /></div>
          </div>
          <div className="hook-row">
            <span className="prodtype">② 商户 ID（pid）</span>
            <div className="secret"><code>{account.pid}</code><CopyButton text={account.pid} /></div>
          </div>
          <div className="hook-row">
            <span className="prodtype">③ 商户密钥（key）· 相当于密码，只填在你自己系统的后台，不要发给别人</span>
            <SecretBox secret={account.secret} />
          </div>
          <form action={setEpayChannelAction} className="hook-row">
            <input type="hidden" name="mode" value={mode} />
            <span className="prodtype">用哪个支付宝产品收款（要选你在支付宝那边已经开通的）</span>
            <div className="hook-form">
              <select name="channel" defaultValue={account.channel} aria-label="收款产品">
                <option value="qr">订单码支付（不用 ICP 备案）</option>
                <option value="web">电脑网站支付 + 手机网站支付</option>
              </select>
              <button className="btn btn-line btn-sm" type="submit">保存</button>
            </div>
            {warn && <p className="g-warn" style={{ marginTop: 4 }}>{warn} <Link href="/dashboard/alipay#products">去看开通状态</Link></p>}
          </form>
          <p className="prodtype" style={{ marginTop: 8 }}>
            最后使用：{account.lastUsedAt ? fmt.format(new Date(account.lastUsedAt)) : "还没用过"}
          </p>
          {/* 这两个按钮点一下就生效，收起来放，免得手滑把正在收款的网站弄断 */}
          <div style={{ marginTop: 12 }}>
            <More title="换密钥，或者停用">
              <p className="g-note">
                这两个操作点了<b>马上生效</b>：正在用这组值的网站会立刻收不了款，要到你的系统后台把新的值重新填一遍才能恢复。不确定就不要点。
              </p>
              <div className="row-actions" style={{ marginTop: 10, justifyContent: "flex-start" }}>
                <form action={resetEpaySecretAction}>
                  <input type="hidden" name="mode" value={mode} />
                  <button className="btn-quiet" type="submit">换一个新密钥（旧的立即失效）</button>
                </form>
                <form action={disableEpayAction}>
                  <input type="hidden" name="mode" value={mode} />
                  <button className="btn-danger" type="submit">停用（商户 ID 和密钥一起作废）</button>
                </form>
              </div>
            </More>
          </div>
        </>
      )}
    </div>
  );
}
