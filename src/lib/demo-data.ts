/**
 * 演示数据：收银台和商户后台在接入数据库之前先用它渲染。
 * 和设计稿保持一致，接上真实订单后删除。
 */

export interface DemoLink {
  code: string;
  merchant: { name: string; domain: string; initial: string };
  title: string;
  desc: string;
  thumb: string;
  price: string;
  discount?: string;
  total: string;
  mode: "count" | "duration" | "points" | "buyout";
  status: "on" | "draft";
  sold: number;
}

export const DEMO_LINKS: DemoLink[] = [
  {
    code: "7Kq2",
    merchant: { name: "LingoFix 简历工坊", domain: "lingofix.app", initial: "L" },
    title: "AI 简历润色 · 10 次卡",
    desc: "即刻收 · 按次数 · 有效期 90 天",
    thumb: "CV",
    price: "39.90",
    discount: "10.00",
    total: "29.90",
    mode: "count",
    status: "on",
    sold: 412,
  },
  {
    code: "Pm8x",
    merchant: { name: "LingoFix 简历工坊", domain: "lingofix.app", initial: "L" },
    title: "Pro 会员 · 月卡",
    desc: "即刻收 · 按时长 · 30 天",
    thumb: "PRO",
    price: "19.00",
    total: "19.00",
    mode: "duration",
    status: "on",
    sold: 236,
  },
  {
    code: "draft-points",
    merchant: { name: "LingoFix 简历工坊", domain: "lingofix.app", initial: "L" },
    title: "积分包 500 点",
    desc: "即刻收 · 点数",
    thumb: "PT",
    price: "49.00",
    total: "49.00",
    mode: "points",
    status: "draft",
    sold: 0,
  },
];

export const MODE_LABEL: Record<DemoLink["mode"], string> = {
  count: "次数",
  duration: "时长",
  points: "点数",
  buyout: "买断",
};

export type OrderState = "ok" | "warn" | "bad";

export const DEMO_ORDERS: [string, string, string, string, OrderState, string, string][] = [
  ["22:14", "AI 简历润色 · 10 次卡", "即刻收", "zha***@qq.com", "ok", "已支付", "29.90"],
  ["22:02", "Pro 会员 · 月卡", "即刻收", "138****2207", "ok", "已支付", "19.00"],
  ["21:47", "翻译 API 调用 ×15", "machine pay", "agent · cursor", "ok", "已支付", "3.00"],
  ["21:30", "作品集模板下载", "vibe pay", "wan***@163.com", "warn", "待付款", "68.00"],
  ["21:12", "AI 简历润色 · 10 次卡", "即刻收", "lii***@126.com", "bad", "已退款", "29.90"],
  ["20:58", "Pro 会员 · 年卡", "即刻收", "186****9031", "ok", "已支付", "168.00"],
];

export const DEMO_SERIES = {
  cur: [412, 388, 455, 501, 476, 530, 612, 580, 548, 603, 690, 655, 720, 702, 688, 745, 812, 770, 736, 798, 864, 830, 905, 880, 842, 915, 968, 1004, 987, 1042],
  prev: [350, 362, 340, 398, 410, 402, 445, 430, 468, 455, 480, 512, 498, 520, 535, 548, 530, 566, 590, 575, 602, 615, 640, 628, 655, 662, 690, 705, 712, 730],
  /** 第一天的日期（月从 0 开始） */
  start: { year: 2026, month: 9, day: 2 },
};
