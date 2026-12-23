/**
 * 代商户开通「订单码支付」的纯规则（不碰数据库和网络，方便测试）：
 * 表单校验、经营类目、申请单状态的中文说明、支付宝错误码的提示。
 *
 * 接口（2026-11-07 核对，opendocs isv/04ekhb 代开通通用流程）：
 *   alipay.open.agent.create（开启事务，拿 batch_no）
 *   → alipay.open.agent.common.sign（提交资料和照片，multipart）
 *   → alipay.open.agent.commonsign.confirm（提交事务，拿 order_no）
 *   → alipay.open.agent.order.query（查状态；MERCHANT_CONFIRM 时返回 confirm_url 给商户确认）
 * 代开通不需要 app_auth_token；商户确认后还要在「收款账户」扫码授权，BBpay 才能代他下单。
 */

/** 订单码支付的产品码（支付宝产品中心 I1080300001000068149）。 */
export const ORDER_CODE_PRODUCT = "I1080300001000068149";

/** 商家平台自助签约订单码支付的页面（代开通被退回时给商户兜底）。 */
export const SELF_SIGN_URL = "https://b.alipay.com/page/product-mall/product-detail/I1080300001000068149";

/** 照片限制：支付宝要求 5KB～5MB，png/bmp/gif/jpg/jpeg。浏览器先压缩，服务端再挡一次。 */
export const PHOTO_MIN = 5 * 1024;
export const PHOTO_MAX = 5 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/gif", "image/bmp"] as const;

/**
 * 经营类目（支付宝《商家经营类目 2.0》opendocs common/02khjv，只挑了小店常见、且不需要特殊资质的）。
 * 提交给支付宝的 mcc_code 是「一级_二级」，例如 A0001_B0006。
 */
export const CATEGORIES: { group: string; items: [code: string, name: string][] }[] = [
  {
    group: "餐饮",
    items: [
      ["A0001_B0006", "小吃/熟食"], ["A0001_B0004", "中式快餐"], ["A0001_B0009", "饮品/甜品"],
      ["A0001_B0010", "烘焙糕点"], ["A0001_B0012", "咖啡馆/茶馆"], ["A0001_B0001", "中式正餐"],
    ],
  },
  {
    group: "零售",
    items: [
      ["A0002_B0013", "杂货店"], ["A0002_B0201", "食品零售"], ["A0002_B0021", "水果店"],
      ["A0002_B0026", "服饰鞋包"], ["A0002_B0027", "美妆个护"], ["A0002_B0036", "鲜花/绿植"],
      ["A0002_B0031", "图文音像/工美乐器"], ["A0002_B0030", "3C数码/家用电器"], ["A0002_B0033", "宠物/宠物用品"],
      ["A0002_B0203", "办公用品"],
    ],
  },
  {
    group: "生活服务",
    items: [
      ["A0003_B0044", "美发/美容/美甲服务"], ["A0003_B0046", "家政/清洁服务"], ["A0003_B0047", "电器/家具/其他维修"],
      ["A0003_B0053", "婚介/婚庆/摄影服务"], ["A0003_B0054", "广告/会展/图文印刷"], ["A0003_B0112", "在线工具"],
      ["A0004_B0064", "健身房/瑜伽/舞蹈"],
    ],
  },
  {
    group: "互联网服务",
    items: [
      ["A0007_B0121", "软件开发服务"], ["A0007_B0120", "互联网数据服务"], ["A0007_B0126", "网络推广/网络广告"],
    ],
  },
];

const CATEGORY_CODES = new Set(CATEGORIES.flatMap((g) => g.items.map(([c]) => c)));

export function categoryName(code: string): string | null {
  for (const g of CATEGORIES) for (const [c, n] of g.items) if (c === code) return `${g.group} · ${n}`;
  return null;
}

/** 商户填的资料（文字部分；照片单独校验）。 */
export interface SignInput {
  /** 要开通的支付宝账号：已绑定时用绑定的 2088 开头 UID，否则是商户填的登录账号（手机号或邮箱）。 */
  account: string;
  contactName: string;
  contactMobile: string;
  contactEmail?: string;
  shopName: string;
  mccCode: string;
  provinceCode: string;
  cityCode: string;
  districtCode: string;
  address: string;
  /** 营业执照：选填。填了号码就要有照片。 */
  licenseNo?: string;
  hasLicensePic: boolean;
}

const MOBILE = /^1\d{10}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UID = /^2088\d{12}$/;
const REGION = /^\d{6}$/;

/** 校验资料，返回第一条错误；没问题返回 null。 */
export function validateSignInput(i: SignInput): string | null {
  const account = i.account.trim();
  if (!account) return "请填写要开通的支付宝账号（手机号或邮箱）";
  if (!UID.test(account) && !MOBILE.test(account) && !EMAIL.test(account)) return "支付宝账号要填登录用的手机号或邮箱";
  if (!i.contactName.trim() || i.contactName.trim().length > 20) return "请填写联系人姓名（20 个字以内）";
  if (!MOBILE.test(i.contactMobile.trim())) return "联系人手机号要填 11 位中国大陆手机号";
  if (i.contactEmail && !EMAIL.test(i.contactEmail.trim())) return "联系人邮箱格式不对";
  const shop = i.shopName.trim();
  if (!shop || shop.length > 60) return "请填写店铺名称（60 个字以内）";
  if (/^[\d\s\p{P}\p{S}]+$/u.test(shop)) return "店铺名称不能只有数字或符号";
  if (!CATEGORY_CODES.has(i.mccCode)) return "请选择经营类目";
  if (!REGION.test(i.provinceCode) || !REGION.test(i.cityCode) || !REGION.test(i.districtCode)) return "请选择店铺所在的省、市、区";
  if (i.cityCode.slice(0, 2) !== i.provinceCode.slice(0, 2) || i.districtCode.slice(0, 2) !== i.provinceCode.slice(0, 2)) {
    return "省、市、区不匹配，请重新选择";
  }
  const addr = i.address.trim();
  if (addr.length < 4 || addr.length > 120) return "请填写详细地址（街道、门牌号）";
  const lic = i.licenseNo?.trim();
  if (lic && !/^[0-9A-Z]{15,18}$/i.test(lic)) return "营业执照号是 15 位注册号或 18 位统一社会信用代码";
  if (lic && !i.hasLicensePic) return "填了营业执照号，还需要上传营业执照照片";
  if (!lic && i.hasLicensePic) return "上传了营业执照照片，还需要填营业执照号";
  return null;
}

/** 照片校验（大小、格式）。 */
export function validatePhoto(label: string, f: { size: number; type: string } | null, required: boolean): string | null {
  if (!f || f.size === 0) return required ? `请上传${label}` : null;
  if (!(PHOTO_TYPES as readonly string[]).includes(f.type)) return `${label}只支持 jpg、png、gif、bmp 格式`;
  if (f.size < PHOTO_MIN) return `${label}太小了（不到 5KB），请换一张清晰的照片`;
  if (f.size > PHOTO_MAX) return `${label}超过 5MB，请换一张小一点的照片`;
  return null;
}

/** 支付宝申请单状态（alipay.open.agent.order.query 的 order_status）。 */
export type OrderStatus =
  | "MERCHANT_INFO_HOLD" | "MERCHANT_AUDITING" | "MERCHANT_CONFIRM" | "MERCHANT_CONFIRM_SUCCESS"
  | "MERCHANT_CONFIRM_TIME_OUT" | "MERCHANT_APPLY_ORDER_CANCELED";

/** 终态：不用再查了。 */
export function isFinalStatus(s: string): boolean {
  return s === "MERCHANT_CONFIRM_SUCCESS" || s === "MERCHANT_CONFIRM_TIME_OUT" || s === "MERCHANT_APPLY_ORDER_CANCELED";
}

export function statusLabel(s: string): { text: string; tone: "ok" | "warn" | "err" | "info" } {
  switch (s) {
    case "MERCHANT_AUDITING": return { text: "支付宝审核中", tone: "info" };
    case "MERCHANT_CONFIRM": return { text: "待你确认", tone: "warn" };
    case "MERCHANT_CONFIRM_SUCCESS": return { text: "已开通", tone: "ok" };
    case "MERCHANT_CONFIRM_TIME_OUT": return { text: "超时未确认", tone: "err" };
    case "MERCHANT_APPLY_ORDER_CANCELED": return { text: "未通过", tone: "err" };
    case "MERCHANT_INFO_HOLD": return { text: "资料待修改", tone: "err" };
    default: return { text: "已提交", tone: "info" };
  }
}

/**
 * 产品签约状态里的「受限生效」：合约生效但资料不全（例如没有营业执照），额度是单笔 2000、单日 20000。
 * order.query 的 product_agent_status_infos[].status。
 */
export function productStatusLabel(s: string | null | undefined): string | null {
  switch (s) {
    case "valid": return "已生效";
    case "restrictValid": return "已生效（受限：单笔 ≤ 2000 元、单日 ≤ 20000 元）";
    case "audit": return "审核中";
    case "waitConfirm": return "待确认";
    case "auditReject": return "审核未通过";
    case "invalid": case "restrictInvalid": return "已失效";
    default: return null;
  }
}

/**
 * 支付宝错误 → 给商户看的中文提示。
 * selfSign = true 表示建议商户改去商家平台自助签约（自助签约时营业执照是选填）。
 */
export function signErrorHint(code: string, subCode: string | undefined, subMsg: string | undefined): { message: string; selfSign: boolean; ops: boolean } {
  const sub = subCode ?? "";
  const msg = subMsg ?? "";
  const text = `${sub} ${msg}`;
  if (/ISV_APP_NO_ORDER_PACKAGE|ISV_APP_ORDER_PACKAGE_EMPTY|OPEN_API_SIGN_ISV_NOT_IN_WHITELIST|NOT_ISV_APP_TYPE|insufficient-isv-permissions/i.test(text)) {
    return { message: "BBpay 的代开通权限还没开好，我们正在处理。你也可以先到支付宝商家平台自己签约。", selfSign: true, ops: true };
  }
  if (/BUSINESS_LICENSE|营业执照|license/i.test(text)) {
    return {
      message: "支付宝要求个人账号通过服务商代开通时提供营业执照。没有执照的话，可以到支付宝商家平台自己签约（执照选填，额度单笔 2000、单日 20000）。",
      selfSign: true, ops: false,
    };
  }
  if (/MERCHANT_IS_NOT_EXIST|MERCHANT_NOT_ACTIVED/.test(sub)) return { message: "找不到这个支付宝账号，请检查手机号或邮箱是否填对。", selfSign: false, ops: false };
  if (/MERCHANT_NOT_CERTIFIED|UN_SUPPORT_ACCOUNT_CERTIFY_LEVEL|MERCHANT_NEED_FACE_CERTIFY/.test(sub)) {
    return { message: "这个支付宝账号还没完成实名认证（或需要人脸认证）。请先在支付宝 App 里完成认证再提交。", selfSign: false, ops: false };
  }
  if (/ANT_PRODUCT_CONFLICT/.test(sub)) return { message: "这个支付宝账号已经签约过订单码支付（或同类产品），不用再开通，直接扫码绑定就能收款。", selfSign: false, ops: false };
  if (/MERCHANT_SIGN_PRODUCT_IN_AUDIT/.test(sub)) return { message: "这个支付宝账号已有一份签约申请在审核中，请等审核结束再试。", selfSign: false, ops: false };
  if (/SHOP_SIGN_BOARD_PIC_RISK/.test(sub)) return { message: "门头照没有通过检查：请上传能看清招牌和店名的真实门头照片。", selfSign: false, ops: false };
  if (/NOT_MATCHED_SSU_OR_PS/.test(sub)) return { message: "这个经营类目不能开通订单码支付，请换一个更贴近实际经营的类目。", selfSign: false, ops: false };
  if (/CHECK_MERCHANT_ACCESS_CERT_PUNISHED|MERCHANT_STATE_NOT_SATISFY|USER_ACCOUNT_IS_BLOCK|RISK_ADVICE_ERROR|ADMIT_ORDER_NO_PASS/.test(sub)) {
    return { message: `支付宝没有通过这个账号的开通预检${msg ? `：${msg}` : ""}。可以试试到商家平台自己签约，或联系支付宝客服 95188。`, selfSign: true, ops: false };
  }
  if (/USER_CARD_BALANCE_PAY_CLOSED/.test(sub)) return { message: "这个支付宝账号关闭了余额收款功能，请先在支付宝里开启再提交。", selfSign: false, ops: false };
  if (/FILE_/.test(sub)) return { message: "照片格式或大小不符合要求（5KB～5MB 的 jpg/png），请换一张。", selfSign: false, ops: false };
  if (/INVALID_CONTACT_MOBILE/.test(sub)) return { message: "联系人手机号不对，请填 11 位手机号。", selfSign: false, ops: false };
  if (/INVALID_CONTACT/.test(sub)) return { message: "联系人信息不对，请检查姓名和邮箱。", selfSign: false, ops: false };
  if (/SYSTEM_ERROR|UNKNOWN_EXCEPTION/.test(sub) || code === "20000") return { message: "支付宝系统繁忙，请稍后再提交一次。", selfSign: false, ops: false };
  return { message: `支付宝退回了申请${msg ? `：${msg}` : ""}${sub ? `（${sub}）` : ""}`, selfSign: true, ops: false };
}
