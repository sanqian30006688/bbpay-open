import { handleMapiPhp } from "@/lib/epay/handlers";

/** 易支付兼容：程序化收单（返回 JSON），见 lib/epay/handlers.ts。 */
export const GET = handleMapiPhp;
export const POST = handleMapiPhp;
