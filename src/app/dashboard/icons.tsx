// 后台导航图标（来自设计稿）
const P = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8 } as const;

export const Icon = {
  overview: <svg {...P}><path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 4v3h6V4z" /></svg>,
  orders: <svg {...P}><path d="M4 6h16M4 12h16M4 18h10" /></svg>,
  products: <svg {...P}><path d="M20 12l-8 8-8-8 8-8h8z" /><circle cx="15.5" cy="8.5" r="1.2" /></svg>,
  settle: <svg {...P}><path d="M3 7h18v10H3zM3 11h18" /></svg>,
  keys: <svg {...P}><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M17 6l3 3" /></svg>,
  webhook: <svg {...P}><path d="M4 12h4l3-7 3 14 3-7h3" /></svg>,
  settings: <svg {...P}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>,
  plus: <svg {...P}><path d="M12 5v14M5 12h14" /></svg>,
  shop: <svg {...P}><path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6" /></svg>,
  pulse: <svg {...P}><path d="M3 12h4l2-5 4 10 2-5h6" /></svg>,
  shield: <svg {...P}><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" /></svg>,
  back: <svg {...P}><path d="M15 6l-6 6 6 6" /></svg>,
  plug: <svg {...P}><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" /></svg>,
  docs: <svg {...P}><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" /></svg>,
  ticket: <svg {...P}><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4zM14 6v12" /></svg>,
  me: <svg {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" /></svg>,
  help: <svg {...P}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.2a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.3 1-1.3 1.9M12 16.8v.2" /></svg>,
  route: <svg {...P}><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M8.5 18H14a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h5.5" /></svg>,
};
