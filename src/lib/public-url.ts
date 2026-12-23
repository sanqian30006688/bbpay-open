/**
 * 网站对外地址（NEXT_PUBLIC_SITE_URL，构建时写进页面），用在文档示例、接入教程里给商户看的网址。
 * 服务端要按当前请求的域名拼地址时用 src/lib/site.ts 的 siteUrl()。
 */
export const PUBLIC_SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://your-domain.example").replace(/\/+$/, "");

/** 不带协议的域名，比如 pay.example.com，用在正文里。 */
export const PUBLIC_SITE_HOST = PUBLIC_SITE_URL.replace(/^https?:\/\//, "");
