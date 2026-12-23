import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { currentMerchant } from "@/lib/merchants/session";
import { priceView } from "@/lib/billing/promo";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "开通 BBpay" };

/** 注册 /signup?plan=basic|pro：免费注册直接进后台；签约好支付宝产品、要正式收款时再付月费。已登录直接进后台。 */
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  if (await currentMerchant().catch(() => null)) redirect("/dashboard");
  const { plan } = await searchParams;
  const prices = priceView();
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Logo />
        <h1>免费注册 BBpay</h1>
        <p className="sub">注册不用付钱：先授权支付宝、看清楚你的账户能签哪些收款产品，用测试 Key 跑通。能正式收款了再付第一个月。</p>
        {prices.promo && (
          <div className="notice ok">{prices.promo.name} {prices.promo.off}：{prices.promo.endsLabel}（北京时间）前付第一个月，月费按折后价。</div>
        )}
        <SignupForm defaultPlan={plan === "pro" ? "pro" : "basic"} prices={prices} />
      </div>
    </main>
  );
}
