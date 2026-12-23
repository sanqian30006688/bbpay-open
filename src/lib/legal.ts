/**
 * 服务协议 / 隐私政策的公共信息。改了协议内容就把 LEGAL_VERSION 改成新的生效日期，
 * 新注册的商户会记下自己同意的是哪一版（merchants.terms_version）。
 *
 * 运营主体和联系邮箱从环境变量读（见 .env.example），部署前一定要填成你自己的。
 * /terms 和 /privacy 只是模板，上线前请按你的实际情况和当地法律修改，最好请律师看一遍。
 */
export const LEGAL_VERSION = "2026-11-01";

/** 网站的运营主体（公司全称）。 */
export const OPERATOR = process.env.NEXT_PUBLIC_OPERATOR_NAME?.trim() || "（未填写运营主体）";

/** 与商户签约、作为支付宝服务商对接的主体（必须是开了服务商应用的支付宝企业账号对应的公司）。没填就和运营主体相同。 */
export const CONTRACTING_ENTITY = process.env.NEXT_PUBLIC_CONTRACTING_ENTITY?.trim() || OPERATOR;

/** 对外联系邮箱（协议、隐私、投诉、后台人工邮件的发件人）。 */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || "support@example.com";
