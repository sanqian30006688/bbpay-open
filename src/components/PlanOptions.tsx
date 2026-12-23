import { yuan, type PriceView } from "@/lib/billing/promo";

/** 开通 / 续费的套餐下拉选项：活动期间显示折后价和原价。 */
export function PlanOptions({ prices }: { prices: PriceView }) {
  const label = (plan: "basic" | "pro", name: string) => {
    const now = yuan(prices.now[plan]);
    return prices.promo
      ? `${name} · ¥${now} / 月（${prices.promo.off}，原价 ¥${yuan(prices.list[plan])}）`
      : `${name} · ¥${now} / 月`;
  };
  return (
    <>
      <option value="basic">{label("basic", "基础版")}</option>
      <option value="pro">{label("pro", "专业版")}</option>
    </>
  );
}
