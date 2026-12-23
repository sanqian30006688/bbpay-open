/**
 * 「钱怎么走」动画示意图：蓝色虚线是 BBpay 走的指令和通知，绿色实线是钱。
 * 钱从买家 → 支付宝 → 商户自己的支付宝账户，从不经过 BBpay。
 * 桌面横版、手机竖版两张 SVG，用 CSS 切换；流动的光点用 SVG animateMotion。
 */
type Node = { x: number; y: number; w: number; h: number; t: string; s: string; kind?: "bb" | "ali" | "you" };
type Edge = { d: string; money?: boolean; label: string; lx: number; ly: number; anchor?: "start" | "middle" | "end"; rev?: boolean };

function Diagram({ id, vb, nodes, edges }: { id: string; vb: string; nodes: Node[]; edges: Edge[] }) {
  return (
    <svg viewBox={vb} className={`mf-svg mf-${id}`} role="img" aria-label="资金流向：买家付款到支付宝，支付宝直接结算到你的账户；BBpay 只负责下单和通知">
      <defs>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor="#fff" />
          <stop offset=".35" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      {edges.map((e, i) => (
        <g key={i} className={e.money ? "mf-money" : "mf-info"}>
          <path id={`${id}-p${i}`} d={e.d} className="mf-track" />
          <path d={e.d} className="mf-flow" />
          <text x={e.lx} y={e.ly} textAnchor={e.anchor ?? "middle"} className="mf-label">{e.label}</text>
          {[0, 1, 2].map((k) => (
            <circle key={k} r={e.money ? 5 : 3.5} fill={`url(#${id}-glow)`} className="mf-dot">
              <animateMotion dur={e.money ? "2.4s" : "3s"} begin={`${k * (e.money ? 0.8 : 1)}s`} repeatCount="indefinite" keyPoints={e.rev ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear">
                <mpath href={`#${id}-p${i}`} />
              </animateMotion>
            </circle>
          ))}
        </g>
      ))}
      {nodes.map((n) => (
        <g key={n.t} className={`mf-node${n.kind ? ` mf-${n.kind}` : ""}`}>
          <rect x={n.x} y={n.y} width={n.w} height={n.h} rx="16" />
          <text x={n.x + n.w / 2} y={n.y + n.h / 2 - 3} textAnchor="middle" className="mf-t">{n.t}</text>
          <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 15} textAnchor="middle" className="mf-s">{n.s}</text>
        </g>
      ))}
    </svg>
  );
}

const W = 200, H = 72;
const DESKTOP: { nodes: Node[]; edges: Edge[] } = {
  nodes: [
    { x: 40, y: 40, w: W, h: H, t: "你的网站", s: "调用 BBpay API" },
    { x: 380, y: 40, w: W, h: H, t: "BBpay", s: "签名 · 下单 · 通知", kind: "bb" },
    { x: 40, y: 268, w: W, h: H, t: "买家", s: "支付宝扫码 / 唤起 App" },
    { x: 380, y: 268, w: W, h: H, t: "支付宝", s: "收款与清算", kind: "ali" },
    { x: 720, y: 268, w: W, h: H, t: "你的支付宝账户", s: "资金直接到账", kind: "you" },
  ],
  edges: [
    { d: "M240 66 H380", label: "创建订单", lx: 310, ly: 56 },
    { d: "M240 88 H380", label: "Webhook 通知", lx: 310, ly: 108, rev: true },
    { d: "M470 112 V268", label: "代调用支付宝接口", lx: 460, ly: 194, anchor: "end" },
    { d: "M490 112 V268", label: "异步通知 · 验签", lx: 500, ly: 194, anchor: "start", rev: true },
    { d: "M240 304 H380", money: true, label: "付款 ¥29.90", lx: 310, ly: 294 },
    { d: "M580 304 H720", money: true, label: "直接结算", lx: 650, ly: 294 },
  ],
};

const MW = 196, MH = 64;
const MOBILE: { nodes: Node[]; edges: Edge[] } = {
  nodes: [
    { x: 154, y: 10, w: MW, h: MH, t: "你的网站", s: "调用 BBpay API" },
    { x: 154, y: 168, w: MW, h: MH, t: "BBpay", s: "签名 · 下单 · 通知", kind: "bb" },
    { x: 154, y: 326, w: MW, h: MH, t: "支付宝", s: "收款与清算", kind: "ali" },
    { x: 10, y: 326, w: 104, h: MH, t: "买家", s: "扫码付款" },
    { x: 154, y: 484, w: MW, h: MH, t: "你的支付宝账户", s: "资金直接到账", kind: "you" },
  ],
  edges: [
    { d: "M252 74 V168", label: "创建订单 · Webhook", lx: 240, ly: 126, anchor: "end" },
    { d: "M252 232 V326", label: "代调用支付宝", lx: 240, ly: 284, anchor: "end" },
    { d: "M114 358 H154", money: true, label: "付款", lx: 134, ly: 348 },
    { d: "M252 390 V484", money: true, label: "直接结算", lx: 240, ly: 442, anchor: "end" },
  ],
};

export function MoneyFlow() {
  return (
    <div className="mf">
      <Diagram id="mfd" vb="0 0 960 360" {...DESKTOP} />
      <Diagram id="mfm" vb="0 0 360 560" {...MOBILE} />
      <div className="mf-legend">
        <span><i className="l-info" />指令与通知（BBpay）</span>
        <span><i className="l-money" />资金（支付宝直连）</span>
      </div>
    </div>
  );
}
