import { handleApiPhp } from "@/lib/epay/handlers";

/** 易支付兼容：查单（act=order）、查商户（act=query），见 lib/epay/handlers.ts。 */
export const GET = handleApiPhp;
export const POST = handleApiPhp;
