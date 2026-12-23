import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/lib/merchants/session";
import { alipayFor } from "@/lib/alipay/client";
import { getBinding, getSignStatus, refreshSignStatus, type SignStatusSnapshot } from "@/lib/merchants/alipay-auth";
import { SIGN_STATE_LABEL, type ProductSignStatus } from "@/lib/alipay/sign-status-rules";
import { BIND_FAQ, BIND_PREPARE, BIND_STEPS, PRODUCT_GUIDES, WHICH_PRODUCT, type GuideChannel } from "@/lib/alipay/setup-guide";
import { maskAlipayUserId } from "@/lib/alipay/auth-link";
import { Checklist, More, Steps } from "../guide";
import { AuthPanel, UnbindButton } from "./AuthPanel";
import { ProductCard, STATE_CHIP } from "./ProductCard";
import { HashOpen, RefreshSignStatus } from "./Refresh";

export const metadata: Metadata = { title: "收款账户 · BBpay" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

/** 签约状态多久刷新一次（打开页面时） */
const SIGN_STATUS_TTL_MS = 10 * 60_000;
/** 刚绑定成功的几分钟里，顶部多显示一句「绑定成功，接着做第 2 步」 */
const JUST_BOUND_MS = 3 * 60_000;
const CHANNELS: GuideChannel[] = ["wap", "page", "qr"];
/** 当面付：老产品，只有商户确实有它的时候才显示 */
const FACE_TO_FACE = "I1011000100000000001";

/** 打开页面时：上次查询超过 10 分钟就重新向支付宝查一次；查不了就用上次的结果。 */
async function loadSignStatus(merchantId: string): Promise<SignStatusSnapshot | null> {
  const last = await getSignStatus(merchantId).catch(() => null);
  if (last?.checkedAt && Date.now() - Date.parse(last.checkedAt) < SIGN_STATUS_TTL_MS) return last;
  return (await refreshSignStatus(merchantId).catch(() => null)) ?? last;
}

/** 支付宝没返回、或者还没查到时，按「状态未知」显示这个产品。 */
function itemFor(items: ProductSignStatus[] | null | undefined, channel: GuideChannel): ProductSignStatus {
  const g = PRODUCT_GUIDES[channel];
  return items?.find((i) => i.code === g.code) ?? { code: g.code, name: g.name, channel, status: null, state: "unknown" };
}

/**
 * 收款账户 /dashboard/alipay：第 1 步绑定自己的支付宝（第三方应用授权），第 2 步向支付宝开通收款产品。
 * 钱直接进商户自己的支付宝，BBpay 不经手。
 */
export default async function AlipayBindingPage() {
  const m = await requireMerchant();
  const binding = await getBinding(m.id);
  const testOn = alipayFor("test") !== null;
  const liveOn = alipayFor("live") !== null;
  const signStatus = binding && liveOn ? await loadSignStatus(m.id) : null;
  const items = signStatus?.items ?? null;
  const signed = (items ?? []).filter((i) => i.state === "signed");
  const face = items?.find((i) => i.code === FACE_TO_FACE && i.state !== "none" && i.state !== "unknown");
  const justBound = binding ? Date.now() - Date.parse(binding.authorizedAt) < JUST_BOUND_MS : false;
  // 要商户自己动手的：等确认、没通过、到期了
  const attention = CHANNELS.map((c) => itemFor(items, c)).filter((i) => i.state === "confirm" || i.state === "rejected" || i.state === "invalid");
  const which = (
    <div className="g-which">
      <b>我该开通哪个？</b>
      <ul>
        {WHICH_PRODUCT.map((w, n) => (
          <li key={w.when}>
            <span>{w.when}</span>
            {n === 0 ? <a href="#wap">{w.pick} ↓</a> : n === 1 ? <a href="#qr">{w.pick} ↓</a> : <span>{w.pick}，办法见 <Link href="/guide#prepare">开通指南</Link></span>}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <>
      <HashOpen />
      <div className="topbar">
        <div>
          <h1>收款账户</h1>
          <div className="sub">把你自己的支付宝接进来。买家付的钱由支付宝直接打给你，BBpay 不经手。这一页一共两步。</div>
        </div>
      </div>

      <div className="panel" id="bind">
        <div className="panel-h">
          <h3>第 1 步 · 绑定你的支付宝</h3>
          {binding ? <span className="chip ok">已绑定</span> : <span className="chip warn">还没绑定</span>}
        </div>
        <div className="bind-body">
          {binding ? (
            <>
              {justBound && <div className="notice ok" style={{ margin: 0 }}>✓ 绑定成功！接着做下面的第 2 步。</div>}
              <dl className="bind-info">
                <div><dt>支付宝账号</dt><dd className="mono">{maskAlipayUserId(binding.alipayUserId)}</dd></div>
                <div><dt>绑定时间</dt><dd className="num">{fmt.format(new Date(binding.authorizedAt))}</dd></div>
                <div><dt>钱去哪</dt><dd>直接进这个支付宝</dd></div>
              </dl>
            </>
          ) : (
            <>
              <p className="lede">用手机支付宝扫一次码就绑好了，大约 1 分钟。不用填密钥，不用下载东西，不花钱。</p>
              <div className="g-cols">
                <div>
                  <h5>照着做，共 {BIND_STEPS.length} 步</h5>
                  <Steps items={BIND_STEPS} />
                </div>
                <div>
                  <h5>要准备什么</h5>
                  <Checklist items={BIND_PREPARE} />
                </div>
              </div>
              <AuthPanel boundAt={null} />
              <div className="g-faq">
                {BIND_FAQ.map((f) => <More key={f.q} title={f.q}><p>{f.a}</p></More>)}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="panel" id="products" style={{ marginTop: 16 }}>
        <div className="panel-h">
          <h3>第 2 步 · 开通收款产品</h3>
          {!binding ? <span className="chip info">先做第 1 步</span>
            : signed.length > 0 ? <span className="chip ok">已开通 {signed.length} 个，可以收款</span>
            : <span className="chip warn">还没有开通的</span>}
        </div>
        {!binding ? (
          <div className="bind-body">
            <p className="bind-lede">
              先做完上面的第 1 步。绑定以后，这里会显示你的支付宝已经开通了哪些收款产品，没开通的会告诉你一步步怎么开通。
            </p>
            <More title="想先了解一下：要开通哪种产品、要准备什么">
              <div className="bind-body">
                {which}
                <div className="prods">
                  {CHANNELS.map((c) => <ProductCard key={c} item={itemFor(null, c)} guide={PRODUCT_GUIDES[c]} preview />)}
                </div>
              </div>
            </More>
          </div>
        ) : (
          <div className="bind-body">
            {signed.length > 0 ? (
              <p className="lede">
                你的支付宝已经开通了{[...new Set(signed.map((i) => i.name))].map((n) => `「${n}」`).join("、")}，<b>这一步做完了</b>。
                下面是每个收款产品在支付宝那边的状态，想多开通一种也可以照着做。
              </p>
            ) : (
              <p className="lede">
                绑定只是让 BBpay 认得你的支付宝。要真的收到钱，还得向支付宝申请开通<b>至少一种</b>收款产品。
                申请由支付宝审核，一般 1 个工作日。BBpay 不收开通费。
              </p>
            )}
            {attention.length > 0 && (
              <div className="g-attn" role="status">
                <b>需要你处理：</b>
                {attention.map((i) => (
                  <a key={i.code} href={`#${i.channel}`}>「{i.name}」{SIGN_STATE_LABEL[i.state]}，点这里看怎么办 ↓</a>
                ))}
              </div>
            )}
            {signed.length === 0 && which}

            {liveOn && (
              <div className="g-toolbar">
                <RefreshSignStatus />
                <span className="prodtype">
                  {signStatus?.error
                    ? <>这次没查到（{signStatus.error}）{items ? "，下面是上次查到的结果。" : "。"}</>
                    : signStatus?.checkedAt ? <>下面的状态是支付宝返回的，{fmt.format(new Date(signStatus.checkedAt))} 查询。在支付宝办完手续后，点左边按钮马上更新。</> : null}
                </span>
              </div>
            )}
            {signStatus?.error && /app-auth-token/.test(signStatus.error) && (
              <div className="notice" style={{ margin: 0 }}>
                支付宝说没有权限查你的开通状态。多半是早先绑定的时候还没有这项权限：到本页最下面展开「换一个支付宝，或者解除绑定」，用同一个支付宝再扫一次码，一般就好了。
              </div>
            )}

            <div className="prods">
              {CHANNELS.map((c) => <ProductCard key={c} item={itemFor(items, c)} guide={PRODUCT_GUIDES[c]} />)}
              {face && (
                <section className={`prod ${face.state}`}>
                  <div className="prod-h">
                    <h4>当面付</h4>
                    <span className={`chip ${STATE_CHIP[face.state]}`}>{SIGN_STATE_LABEL[face.state]}</span>
                  </div>
                  <p className="prodtype">
                    当面付是支付宝的老产品。部分当面付合约带扫码收款，和「订单码支付」用法一样；已开通的话可以直接试着收一笔，收不了再开通「订单码支付」。
                  </p>
                </section>
              )}
            </div>
            {signed.length > 0 && <More title="我该开通哪个？">{which}</More>}
          </div>
        )}
      </div>

      {binding && (
        <div className="panel" style={{ marginTop: 16 }}>
          <More title="换一个支付宝，或者解除绑定">
            <p className="bind-lede">
              想换成另一个支付宝收款：点下面的按钮生成新二维码，用新的支付宝扫码，就会替换掉现在这个。
              开通了收款产品的支付宝和绑定在这里的支付宝，必须是同一个。
            </p>
            <AuthPanel boundAt={binding.authorizedAt} />
            <div className="bind-foot">
              <UnbindButton />
              <span>解除后，还要到支付宝商家平台的「账号中心」→「授权管理」里取消对 BBpay 的授权，才算彻底断开。</span>
            </div>
          </More>
        </div>
      )}

      {testOn && (
        <div className="panel" style={{ marginTop: 16 }}>
          <More title="只是想先试试？测试模式不用绑定">
            <p className="bind-lede">
              用<b>测试 Key</b>（bbp_test_ 开头）下单不需要绑定支付宝：走的是支付宝的测试环境，里面是假钱，用来检查你的网站有没有接对。
              {liveOn
                ? " 用正式 Key（bbp_live_ 开头）真实收款时，必须先在这里绑定自己的支付宝，钱直接进你的账户。"
                : " 正式收款开通后，必须绑定自己的支付宝才能用正式 Key 收款。"}
              {" "}<Link href="/dashboard/connect">怎么接入 →</Link>
            </p>
          </More>
        </div>
      )}
    </>
  );
}
