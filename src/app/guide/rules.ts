/**
 * 开通指南 /guide 的自查规则：按「账号主体 / ICP 备案 / 实体门店」三个问题，给出能签哪些支付宝收款产品、
 * 资料不全时的额度和期限，以及 BBpay 下单该用哪个 channel。
 *
 * 规则来源（2026-11-06 核对）：
 * - 支付宝《支付产品额度规则》https://opendocs.alipay.com/b/039qjw（更新于 2026-06-18）
 * - 电脑网站支付 https://opendocs.alipay.com/open/00dn7j、手机网站支付 /open/00f7nf、
 *   订单码支付 /open/05osux、当面付 /open/00f7nr
 */

export type Subject = "company" | "individual" | "person";
export type Answers = { subject: Subject; icp: boolean; store: boolean };

export type Level = "best" | "ok" | "trial" | "no";

export type Verdict = {
  key: "wap" | "page" | "qr" | "nowpay";
  name: string;
  channel: string | null;
  level: Level;
  /** 一句话：能不能签、额度和期限。 */
  text: string;
};

const LIMIT_SMALL = "单笔 ≤ 50 元、单日 ≤ 1000 元";
const LIMIT_MID = "单笔 ≤ 2000 元、单日 ≤ 20000 元";

export const SUBJECT_LABEL: Record<Subject, string> = {
  company: "企业",
  individual: "个体工商户",
  person: "个人（没有营业执照）",
};

/** 网站支付（手机 / 电脑）：额度只看「网站资料是否完整（含 ICP）」和「有没有营业执照」。 */
function websitePay(a: Answers): Pick<Verdict, "level" | "text"> {
  const licensed = a.subject !== "person";
  if (a.icp && licensed) return { level: "best", text: "可以签约，不限额，长期有效。" };
  if (a.icp) return { level: "ok", text: `可以签约，长期有效，但没有营业执照时${LIMIT_SMALL}。补营业执照可提额。` };
  if (licensed) {
    return { level: "trial", text: `没有 ICP 备案只能用网站 demo 截图申请试用：${LIMIT_MID}，30 天内补全备案，否则停用。` };
  }
  return { level: "trial", text: `没有 ICP 备案只能用网站 demo 截图申请试用：${LIMIT_SMALL}，30 天内补全，否则停用。` };
}

/** 订单码支付：看店铺信息（招牌照、内景照、店名、地址）和营业执照，不看 ICP。 */
function orderCode(a: Answers): Pick<Verdict, "level" | "text"> {
  if (!a.store) {
    return { level: "no", text: "需要真实的线下门店（招牌照、内景照、经营地址）。没有门店不建议申请：资料不全只有 30 天，到期停用。" };
  }
  if (a.subject !== "person") return { level: "best", text: "可以签约，不需要 ICP 备案，不限额，长期有效。" };
  return {
    level: "ok",
    text: `可以申请，不需要 ICP 备案。没有营业执照时${LIMIT_MID}。部分页面写个人需提供营业执照，以签约页面要求为准。`,
  };
}

export function evaluate(a: Answers): Verdict[] {
  const site = websitePay(a);
  const qr = orderCode(a);
  return [
    { key: "wap", name: "手机网站支付", channel: "wap", ...site },
    { key: "page", name: "电脑网站支付", channel: "page", ...site },
    { key: "qr", name: "订单码支付", channel: "qr", ...qr },
    {
      key: "nowpay",
      name: "即刻收",
      channel: null,
      level: a.subject === "person" ? "ok" : "no",
      text:
        a.subject === "person"
          ? "支付宝给个人创作者的收款方式，实名支付宝就能用。BBpay 正在接入，上线后在后台直接开通。"
          : "主要面向个人创作者；你有营业执照，优先签上面的网站支付或订单码支付。",
    },
  ];
}

/** 结论：按优先级挑出建议走的路，以及还缺什么。 */
export function summary(a: Answers): { title: string; steps: string[] } {
  const licensed = a.subject !== "person";
  if (a.icp && licensed) {
    return {
      title: "条件齐全：签手机网站支付和电脑网站支付",
      steps: [
        "在支付宝商家平台签约「手机网站支付」和「电脑网站支付」，网站链接填已备案的域名。",
        "在 BBpay 后台「收款账户」扫码授权，新建正式 Key。",
        "手机上下单用 channel=wap，电脑上用 channel=page。",
      ],
    };
  }
  if (a.icp) {
    return {
      title: "可以签网站支付，但额度很低",
      steps: [
        `个人账号签网站支付${LIMIT_SMALL}，只适合小额。`,
        "想提额，办个体工商户营业执照后在签约页补充，并把网站备案主体换成执照主体（两者要一致）。",
        "签约后在 BBpay 后台扫码授权，用 channel=wap / page 下单。",
      ],
    };
  }
  if (a.store) {
    return {
      title: "先用订单码支付收款，不需要 ICP 备案",
      steps: [
        "在支付宝商家平台签约「订单码支付」，按要求上传真实的店铺招牌照、内景照、店名和经营地址。",
        "在 BBpay 后台扫码授权，下单用 channel=qr，手机和电脑都能付。",
        licensed ? "同时去办 ICP 备案，备案通过后再签手机网站支付，手机上体验更好。" : "想提额就办个体工商户营业执照；以后有 ICP 备案再签手机网站支付。",
      ],
    };
  }
  if (licensed) {
    return {
      title: "先办 ICP 备案，期间可以试用 30 天",
      steps: [
        "用营业执照的主体给网站做 ICP 备案（服务器需在中国大陆，通常 1 至 3 周）。",
        `等备案期间，可以用网站 demo 截图申请手机网站支付试用：${LIMIT_MID}，30 天内补全备案，否则停用。`,
        "备案通过后在签约页补上备案网址，额度和期限都会放开。",
      ],
    };
  }
  return {
    title: "目前没有能长期用的支付宝收款产品",
    steps: [
      "个人、没有备案、没有门店，支付宝的网站支付只给 30 天试用，订单码支付需要真实门店。",
      "长期方案：办个体工商户营业执照，再用执照主体做 ICP 备案，然后签手机网站支付。",
      "或者等 BBpay 接入即刻收（个人实名支付宝即可收款）。现在可以先用测试 Key 把接入做完。",
    ],
  };
}
