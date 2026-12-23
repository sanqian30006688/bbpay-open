import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { requireMerchant } from "@/lib/merchants/session";
import { listProducts, nowpayEnabled, type NowpayProduct } from "@/lib/nowpay/store";
import { BILLING_LABEL, CAPABILITY_LABEL, nextStep, type CapabilityStatus } from "@/lib/nowpay/rules";
import { deleteProductAction, refreshProductAction } from "./actions";
import { CreateProductForm, SetupCharge, ToggleSale } from "./NowpayForms";
import { PUBLIC_SITE_URL } from "@/lib/public-url";

export const metadata: Metadata = { title: "即刻收商品 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

const CHIP: Record<CapabilityStatus, string> = {
  NOT_CONFIGURED: "", CONFIGURING: "warn", PENDING: "warn", ACTION_REQUIRED: "bad", ENABLED: "ok", DISABLED: "", TERMINATED: "",
};

const PERIOD: Record<string, string> = { WEEK: "周", MONTH: "月", QUARTER: "季", YEAR: "年" };

function optionText(p: NowpayProduct): string {
  if (p.options.length === 0) return "—";
  return p.options.map((o) => {
    const what = o.billingMode === "QUANTITY" ? `${o.quotaAmount ?? ""}${o.quotaUnit === "POINT" ? "积分" : "次"}`
      : o.billingMode === "ONE_TIME_DURATION" ? `1${PERIOD[o.durationPeriod ?? ""] ?? ""}` : "买断";
    return `${o.displayName || what} ¥${o.price}`;
  }).join(" · ");
}

const SAMPLE = `// 1. 用户要用功能前：查能不能用
const r = await fetch(
  \`${PUBLIC_SITE_URL}/api/nowpay/products/resume-pro/access?buyer_id=\${userId}\`,
  { headers: { Authorization: \`Bearer \${process.env.BBPAY_KEY}\` } },
).then((r) => r.json());

if (!r.allowed) {
  // 次数包：POST .../purchase-links 拿购买链接；买断 / 时长包：r.purchase_url 已经带上
}

// 2. 次数包：功能用完后扣一次（request_id 防重复扣）
await fetch("${PUBLIC_SITE_URL}/api/nowpay/products/resume-pro/consumptions", {
  method: "POST",
  headers: { Authorization: \`Bearer \${process.env.BBPAY_KEY}\`, "Content-Type": "application/json" },
  body: JSON.stringify({ buyer_id: userId, amount: 1, reason: "润色一份简历", request_id: taskId }),
});`;

/** 即刻收商品 /dashboard/nowpay：创建商品、在支付宝设置收费、看状态、启停。 */
export default async function NowpayPage() {
  const m = await requireMerchant();
  const enabled = nowpayEnabled();
  const products = enabled ? await listProducts(m.id) : [];
  const manageQr = new Map<string, string>();
  for (const p of products) {
    if (p.managementUrl && nextStep(p.status) === "manage") {
      manageQr.set(p.id, await QRCode.toDataURL(p.managementUrl, { margin: 1, width: 300, errorCorrectionLevel: "M" }));
    }
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>即刻收商品</h1>
          <div className="sub">
            给你网站上的 AI 功能卖次数包、时长包或买断。价格在支付宝里设置，用户在支付宝付款，钱直接进你自己的支付宝；
            BBpay 负责帮你查权益、生成购买链接、扣次数。
          </div>
        </div>
      </div>

      {!enabled ? (
        <div className="panel">
          <div className="panel-h"><h3>即将开放</h3><span className="chip warn">等待支付宝开通</span></div>
          <div className="bind-body">
            <p className="bind-lede">
              即刻收是支付宝 AI 付的「智能收款套件」。BBpay 正在申请成为即刻收合作平台，支付宝开通后这里就能用。
              在那之前，可以先用<Link href="/docs">普通收款接口</Link>按单收费。
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="panel">
            <div className="panel-h"><h3>我的商品</h3><span className="prodtype">{products.length} 个</span></div>
            {products.length === 0 ? <div className="empty">还没有商品。在下面创建第一个。</div> : (
              <div className="np-list">
                {products.map((p) => (
                  <div className="np-item" key={p.id}>
                    <div className="np-head">
                      <div>
                        <b>{p.name}</b>
                        <span className="mono np-key">{p.key}</span>
                      </div>
                      <span className={`chip ${CHIP[p.status]}`}>{CAPABILITY_LABEL[p.status]}</span>
                    </div>
                    <div className="auth np-meta">
                      <div><span>收费方式</span><span>{BILLING_LABEL[p.billingMode]}{p.billingMode === "QUANTITY" ? `（${p.quotaUnit === "POINT" ? "积分" : "次数"}）` : ""}</span></div>
                      <div><span>档位</span><span>{optionText(p)}</span></div>
                      {p.statusReason && <div><span>说明</span><span>{p.statusReason}</span></div>}
                      <div><span>状态更新</span><span className="num">{p.checkedAt ? fmt.format(new Date(p.checkedAt)) : "—"}</span></div>
                    </div>
                    <div className="np-actions">
                      {nextStep(p.status) === "initialize" && <SetupCharge id={p.id} />}
                      {p.status === "ENABLED" && <ToggleSale id={p.id} enable={false} />}
                      {p.status === "DISABLED" && <ToggleSale id={p.id} enable />}
                      <form action={refreshProductAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <button className="btn-quiet" type="submit">刷新状态</button>
                      </form>
                      {p.status === "NOT_CONFIGURED" && !p.checkedAt && (
                        <form action={deleteProductAction}>
                          <input type="hidden" name="id" value={p.id} />
                          <button className="btn-danger" type="submit">删除</button>
                        </form>
                      )}
                    </div>
                    {manageQr.has(p.id) && (
                      <details className="np-manage">
                        <summary>改价格、加档位、看销售（在支付宝里管理）</summary>
                        <div className="bind-qr np-qr">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={manageQr.get(p.id)} width={150} height={150} alt="即刻收商品管理二维码" />
                          <div className="bind-qr-text">
                            <p className="bind-meta">用设置收费时的那个支付宝扫码。在手机上：<a href={p.managementUrl ?? "#"}>直接打开</a></p>
                          </div>
                        </div>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid2" style={{ marginTop: 16 }}>
            <div className="panel">
              <div className="panel-h"><h3>新建商品</h3></div>
              <CreateProductForm />
            </div>
            <div className="panel">
              <div className="panel-h"><h3>在你的网站里调用</h3></div>
              <pre className="codeblock">{SAMPLE}</pre>
              <p className="prodtype" style={{ marginTop: 10 }}>
                buyer_id 用你自己系统里的用户 id。用户付完款跳回你的网站后，再调一次 access 确认，不要只凭跳回就放行。
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
