import { currentMerchant } from "@/lib/merchants/session";
import { getOrderStore } from "@/lib/orders/store";
import { ordersCsv } from "@/lib/orders/csv";
import { bjToday } from "@/lib/admin/access";

/** GET /dashboard/orders/export：导出自己的全部订单（CSV）。 */
export async function GET() {
  const m = await currentMerchant();
  if (!m) return new Response("请先登录", { status: 401 });
  const orders = await getOrderStore().listByMerchant(m.id, 100_000);
  return new Response(ordersCsv(orders), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bbpay-orders-${bjToday()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
