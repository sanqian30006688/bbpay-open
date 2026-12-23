import { NextResponse } from "next/server";
import { currentMerchant } from "@/lib/merchants/session";
import { getBinding } from "@/lib/merchants/alipay-auth";
import { AlipayNotConfiguredError } from "@/lib/alipay/config";
import { validatePhoto, validateSignInput, type SignInput } from "@/lib/signing/rules";
import { SignSubmitError, submitApplication, type Photo } from "@/lib/signing/store";

/**
 * POST /api/dashboard/alipay-sign：商户后台提交「代开通订单码支付」的资料和照片（multipart，登录态鉴权）。
 * 用路由而不是 Server Action，是因为要传照片；浏览器端先把照片压到 2MB 以内（Vercel 请求体上限 4.5MB）。
 */
export async function POST(req: Request) {
  const m = await currentMerchant();
  if (!m) return NextResponse.json({ error: "登录已过期，请刷新页面重新登录" }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "照片太大或网络中断了，请重试" }, { status: 400 });
  }
  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const file = (k: string) => {
    const v = form.get(k);
    return v instanceof File && v.size > 0 ? v : null;
  };

  const binding = await getBinding(m.id);
  const signBoard = file("shop_sign_board_pic");
  const scene = file("shop_scene_pic");
  const license = file("business_license_pic");

  const input: SignInput = {
    // 已绑定支付宝就开通绑定的那个账号（2088 开头的 UID），免得开到别的账号上
    account: binding?.alipayUserId ?? str("account"),
    contactName: str("contact_name"),
    contactMobile: str("contact_mobile"),
    contactEmail: str("contact_email") || m.email,
    shopName: str("shop_name"),
    mccCode: str("mcc_code"),
    provinceCode: str("province"),
    cityCode: str("city"),
    districtCode: str("district"),
    address: str("address"),
    licenseNo: str("license_no") || undefined,
    hasLicensePic: Boolean(license),
  };
  if (str("truthful") !== "1") return NextResponse.json({ error: "请勾选确认资料和照片真实" }, { status: 400 });
  const invalid = validateSignInput(input)
    ?? validatePhoto("门头照", signBoard, true)
    ?? validatePhoto("店内照", scene, true)
    ?? validatePhoto("营业执照照片", license, false);
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });

  const photo = async (f: File, base: string): Promise<Photo> => ({
    name: `${base}.${f.type === "image/png" ? "png" : f.type === "image/gif" ? "gif" : f.type === "image/bmp" ? "bmp" : "jpg"}`,
    type: f.type,
    content: Buffer.from(await f.arrayBuffer()),
  });

  try {
    const app = await submitApplication(m.id, input, {
      signBoard: await photo(signBoard!, "sign_board"),
      scene: await photo(scene!, "scene"),
      license: license ? await photo(license, "license") : undefined,
    });
    return NextResponse.json({ ok: true, id: app.id, status: app.status });
  } catch (err) {
    if (err instanceof SignSubmitError) {
      return NextResponse.json({ error: err.message, self_sign: err.selfSign }, { status: 422 });
    }
    if (err instanceof AlipayNotConfiguredError) {
      return NextResponse.json({ error: "支付宝服务暂时不可用，请稍后再试" }, { status: 503 });
    }
    console.error("[alipay-sign]", err);
    return NextResponse.json({ error: "提交失败，请稍后再试" }, { status: 500 });
  }
}
