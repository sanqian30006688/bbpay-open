import type { ReactNode } from "react";
import Link from "next/link";
import { JOURNEY_LABEL, type Journey, type JourneyStepKey } from "@/lib/billing/onboarding";
import { WHICH_PRODUCT } from "@/lib/alipay/setup-guide";
import { PLAN_PRICE } from "@/lib/admin/access";

/** 进度条上的短名字（手机上五个要排在一行）。 */
const SHORT: Record<JourneyStepKey, string> = { bind: "绑定支付宝", sign: "开通收款", pay: "付月费", connect: "接到网站", first: "收到钱" };

/** 还没轮到的步骤：一句话说它是干什么的。 */
const LATER: Record<JourneyStepKey, string> = {
  bind: "用手机支付宝扫一次码，约 1 分钟。",
  sign: "向支付宝申请开通一种收款产品，支付宝审核约 1 个工作日。",
  pay: "支付宝那边开通好了再付，不会白付。",
  connect: "让你的网站能发起收款。有不用写代码的办法。",
  first: "自己试付一笔，确认钱进了你的支付宝。",
};

interface NowCard {
  title: string;
  body: ReactNode;
  pills: string[];
  cta: { href: string; label: string };
  alt?: { href: string; label: string };
}

const list = (names: string[]) => names.map((n) => `「${n}」`).join("、");

/** 签约这一步分好几种情况：要确认、没通过、到期了、审核中、状态没查到、还没申请。挑最需要商户动手的那个说。 */
function signCard(j: Journey, anchor: (name: string) => string): NowCard {
  if (j.confirm.length > 0) {
    return {
      title: `${list(j.confirm)}审核通过了，还差你在支付宝里点一下确认`,
      body: "打开手机支付宝，在首页搜索「商家平台消息中心」，找到这条待办，点「确认」就开通了。支付宝要求 15 天内确认。",
      pills: ["大约 1 分钟", "在手机支付宝里操作"],
      cta: { href: anchor(j.confirm[0]), label: "看怎么确认" },
    };
  }
  if (j.rejected.length > 0) {
    return {
      title: `支付宝没通过${list(j.rejected)}的申请，改一下再提交`,
      body: (
        <>
          不用慌，这很常见。改好资料可以重新提交，不限次数，也不收费。常见原因和改法我们都列好了，照着改就行。
          {j.pending.length > 0 && <> 另外{list(j.pending)}还在审核中，也可以先等它的结果。</>}
        </>
      ),
      pills: ["重新提交不收费", "支付宝审核约 1 个工作日"],
      cta: { href: anchor(j.rejected[0]), label: "看怎么改" },
      alt: { href: "/dashboard/help#failures", label: "常见问题" },
    };
  }
  if (j.invalid.length > 0) {
    return {
      title: `${list(j.invalid)}已经到期或被停用，需要到支付宝补资料`,
      body: "常见原因是开通时资料不全，支付宝只给了 30 天试用。把资料补全（备案、营业执照或店铺资料）就能恢复，或者改开通另一种产品。",
      pills: ["在支付宝商家平台操作"],
      cta: { href: anchor(j.invalid[0]), label: "看怎么恢复" },
    };
  }
  if (j.pending.length > 0) {
    return {
      title: `支付宝正在审核${list(j.pending)}，等结果就行`,
      body: "一般 1 个工作日出结果。支付宝会发短信和邮件给你，这里也会自动更新。现在什么都不用做。等的时候可以先把网站接好（用测试模式，不花钱）。",
      pills: ["现在不用做任何事", "一般 1 个工作日"],
      cta: { href: "/dashboard/alipay#products", label: "看审核状态" },
      alt: { href: "/dashboard/connect", label: "先去接网站" },
    };
  }
  // 一个产品的状态都没查到：商户可能早就开通了，只是我们看不到，不能催他去申请
  if (j.unknown) {
    return {
      title: "先看看你的支付宝开通了哪些收款产品",
      body: "我们这边还没查到你的开通状态。到「收款账户」页点一下「重新向支付宝查询」；如果页面提示查不了，照提示用同一个支付宝再扫一次码就好。你已经开通过的产品不用重新申请。",
      pills: ["大约 1 分钟", "不花钱"],
      cta: { href: "/dashboard/alipay#products", label: "去收款账户看状态" },
      alt: { href: "/dashboard/help#failures", label: "常见问题" },
    };
  }
  return {
    title: "向支付宝申请开通一种收款产品",
    body: (
      <>
        绑定只是让 BBpay 认得你的支付宝。要真的收到钱，还得向支付宝申请开通一种「收款产品」，由支付宝审核。这一步不花钱。该开通哪种：
        <ul className="jr-which">
          {WHICH_PRODUCT.map((w) => <li key={w.when}><b>{w.when}</b>{w.pick}</li>)}
        </ul>
      </>
    ),
    pills: ["支付宝审核约 1 个工作日", "BBpay 不收开通费"],
    cta: { href: "/dashboard/alipay#products", label: "去开通收款产品" },
    alt: { href: "/guide", label: "不确定选哪个？看开通指南" },
  };
}

function nowCard(j: Journey, anchor: (name: string) => string): NowCard | null {
  switch (j.current) {
    case "bind":
      return {
        title: "绑定你的支付宝",
        body: "买家付的钱要直接进你自己的支付宝，所以先把它绑到 BBpay。用手机支付宝扫一次码就绑好了，不用填密钥，也不用下载任何东西。",
        pills: ["大约 1 分钟", "免费", "随时可以解除"],
        cta: { href: "/dashboard/alipay", label: "去绑定支付宝" },
        alt: { href: "/dashboard/help#bind", label: "先看看怎么操作" },
      };
    case "sign":
      return signCard(j, anchor);
    case "pay":
      return {
        title: "付第一个月月费，打开正式收款",
        body: (
          <>
            你的支付宝已经开通了{list(j.signed)}，可以收款了。付完第一个月，正式收款马上生效。
            按月付，不自动扣款，不想用了不续费就行。
          </>
        ),
        pills: [`基础版 ¥${PLAN_PRICE.basic} / 月起`, "不自动扣款", "付完立即生效"],
        cta: { href: "/dashboard/account", label: "去付第一个月" },
      };
    case "connect":
      return {
        title: "把收款接到你的网站",
        body: "支付宝这边都办好了。最后一件事：让你的网站在买家点「付款」的时候来找 BBpay。按你的网站是怎么做出来的选一种接法，我们一步步带你做。",
        pills: ["现成系统不用写代码", "AI 做的网站复制一段话就行"],
        cta: { href: "/dashboard/connect", label: "选择接入方式" },
      };
    case "first":
      return {
        title: "试付一笔，确认钱能到账",
        body: "都接好了。找另一个支付宝账号（家人或朋友的都行，支付宝不允许自己付给自己），在你的网站上买一个最便宜的东西，真的付一次钱。付完回到这里，「订单」里能看到这一笔、你的支付宝也收到了钱，就全部完成了。",
        pills: ["用小金额试", "要用另一个支付宝付"],
        cta: { href: "/dashboard/orders", label: "去看订单" },
        alt: { href: "/dashboard/help#failures", label: "付不了？看常见问题" },
      };
    default:
      return null;
  }
}

/**
 * 首页的开通进度：上面一排是全部步骤，中间一张大卡片只讲「现在该做的这一步」，下面是做完的和还没轮到的。
 * productAnchor：产品名 → 收款账户页上对应卡片的链接。
 */
export function JourneyCard({ j, account, productAnchor }: { j: Journey; account: string | null; productAnchor: (name: string) => string }) {
  const now = nowCard(j, productAnchor);
  if (!now || !j.current) return null;
  const at = j.steps.findIndex((s) => s.state === "now");
  const doneNote: Partial<Record<JourneyStepKey, string>> = {
    bind: account ? `已绑定支付宝 ${account}` : "已绑定支付宝",
    sign: j.signed.length > 0 ? `已开通${list(j.signed)}` : "已开通收款产品",
    pay: "已付月费",
    connect: "已接到网站",
  };
  return (
    <section className="jr" aria-label="开通进度">
      <ol className="jr-rail">
        {j.steps.map((s, n) => (
          <li key={s.key} className={s.state} aria-current={s.state === "now" ? "step" : undefined}>
            <i>{s.state === "done" ? "✓" : n + 1}</i>
            <span>{SHORT[s.key]}</span>
          </li>
        ))}
      </ol>

      <div className="jr-now">
        <div className="jr-eyebrow">现在做这一步 · 第 {at + 1} 步，共 {j.steps.length} 步</div>
        <h2>{now.title}</h2>
        <div className="jr-body">{now.body}</div>
        <div className="jr-pills">{now.pills.map((p) => <span key={p}>{p}</span>)}</div>
        <div className="jr-cta">
          <Link className="btn btn-primary" href={now.cta.href}>{now.cta.label} →</Link>
          {now.alt && <Link className="jr-alt" href={now.alt.href}>{now.alt.label}</Link>}
        </div>
      </div>

      <ul className="jr-rest">
        {j.steps.map((s, n) => s.state === "now" ? null : (
          <li key={s.key} className={s.state}>
            <b>{s.state === "done" ? "✓" : `${n + 1}.`} {JOURNEY_LABEL[s.key]}</b>
            <span>{s.state === "done" ? doneNote[s.key] : `${LATER[s.key]}（先不用管）`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
