import { handleSubmitPhp } from "@/lib/epay/handlers";

/** 易支付兼容：表单收单（GET / POST），见 lib/epay/handlers.ts。 */
export const GET = handleSubmitPhp;
export const POST = handleSubmitPhp;
