"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIES } from "@/lib/signing/rules";
import { PHOTO_DONT, PHOTO_TIPS } from "@/lib/alipay/setup-guide";

type District = [code: string, name: string];
type City = [code: string, name: string, District[]];
type Province = [code: string, name: string, City[]];

/** 浏览器端把照片压到长边 1600px 的 JPEG，单张一般 200KB～1MB（Vercel 请求体上限 4.5MB）。 */
async function compress(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 300 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    // 压出来不到 5KB（支付宝下限）或反而更大，就用原图
    if (!blob || blob.size < 6 * 1024 || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file; // HEIC 等浏览器解不了的格式，交给服务端校验
  }
}

export interface SignFormProps {
  /** 已绑定的支付宝 UID（打码后显示）；绑定了就开通这个账号。 */
  boundAccount: string | null;
  defaultEmail: string;
  selfSignUrl: string;
  selfSignQr: string;
  /** 上次被退回的资料，方便改了重交 */
  previous?: { shopName: string; mccCode: string; regionCodes: string; address: string } | null;
}

export function SignForm({ boundAccount, defaultEmail, selfSignUrl, selfSignQr, previous }: SignFormProps) {
  const router = useRouter();
  const [regions, setRegions] = useState<Province[] | null>(null);
  const [prevP, prevC, prevD] = (previous?.regionCodes ?? ",,").split(",");
  const [province, setProvince] = useState(prevP ?? "");
  const [city, setCity] = useState(prevC ?? "");
  const [district, setDistrict] = useState(prevD ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selfSign, setSelfSign] = useState(false);

  useEffect(() => {
    fetch("/data/regions.json").then((r) => r.json()).then(setRegions).catch(() => setError("地区列表加载失败，请刷新页面"));
  }, []);

  const cities = useMemo(() => regions?.find((p) => p[0] === province)?.[2] ?? [], [regions, province]);
  const districts = useMemo(() => cities.find((c) => c[0] === city)?.[2] ?? [], [cities, city]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSelfSign(false);
    setPending(true);
    try {
      const fd = new FormData(e.currentTarget);
      for (const k of ["shop_sign_board_pic", "shop_scene_pic", "business_license_pic"]) {
        const f = fd.get(k);
        if (f instanceof File && f.size > 0) fd.set(k, await compress(f));
        else fd.delete(k);
      }
      const res = await fetch("/api/dashboard/alipay-sign", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({ error: res.status === 413 ? "照片太大了，请换小一点的照片" : "提交失败，请稍后再试" }));
      if (!res.ok) {
        setError(data.error ?? "提交失败，请稍后再试");
        setSelfSign(Boolean(data.self_sign));
        return;
      }
      router.refresh();
    } catch {
      setError("网络中断了，请重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="sign-form" onSubmit={onSubmit}>
      <fieldset>
        <legend>支付宝账号</legend>
        {boundAccount ? (
          <p className="sign-note">将为你已绑定的支付宝账号 <b className="mono">{boundAccount}</b> 开通。要换账号，先在「收款账户」重新绑定。</p>
        ) : (
          <label className="field">要开通收款的支付宝账号
            <input name="account" required placeholder="登录支付宝用的手机号或邮箱" autoComplete="off" />
            <small>需要已完成实名认证。开通后钱直接进这个账号。</small>
          </label>
        )}
        <div className="sign-row">
          <label className="field">联系人姓名<input name="contact_name" required maxLength={20} placeholder="与支付宝实名一致" /></label>
          <label className="field">联系人手机号<input name="contact_mobile" required inputMode="numeric" pattern="1\d{10}" placeholder="11 位手机号" /></label>
        </div>
        <label className="field">联系邮箱<input name="contact_email" type="email" defaultValue={defaultEmail} /></label>
      </fieldset>

      <fieldset>
        <legend>店铺信息</legend>
        <label className="field">店铺名称<input name="shop_name" required maxLength={60} defaultValue={previous?.shopName} placeholder="和门头招牌上的名字一致" /></label>
        <label className="field">经营类目
          <select name="mcc_code" required defaultValue={previous?.mccCode ?? ""}>
            <option value="" disabled>请选择</option>
            {CATEGORIES.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.items.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="sign-row three">
          <label className="field">省
            <select name="province" required value={province} onChange={(e) => { setProvince(e.target.value); setCity(""); setDistrict(""); }}>
              <option value="" disabled>{regions ? "请选择" : "加载中…"}</option>
              {regions?.map((p) => <option key={p[0]} value={p[0]}>{p[1]}</option>)}
            </select>
          </label>
          <label className="field">市
            <select name="city" required value={city} onChange={(e) => { setCity(e.target.value); setDistrict(""); }} disabled={!cities.length}>
              <option value="" disabled>请选择</option>
              {cities.map((c) => <option key={c[0]} value={c[0]}>{c[1]}</option>)}
            </select>
          </label>
          <label className="field">区 / 县
            <select name="district" required value={district} onChange={(e) => setDistrict(e.target.value)} disabled={!districts.length}>
              <option value="" disabled>请选择</option>
              {districts.map((d) => <option key={d[0]} value={d[0]}>{d[1]}</option>)}
            </select>
          </label>
        </div>
        <label className="field">详细地址<input name="address" required minLength={4} maxLength={120} defaultValue={previous?.address} placeholder="街道、门牌号，例如 人民路 10 号" /></label>
      </fieldset>

      <fieldset>
        <legend>照片</legend>
        <p className="sign-note">请上传<b>真实拍摄</b>的照片，支付宝会人工审核。没有临街门店的，可以拍工作室或经营场所的门口和内部。</p>
        <ul className="sign-tips">
          {PHOTO_TIPS.map((t) => <li key={t}>{t}</li>)}
        </ul>
        <p className="g-warn">{PHOTO_DONT}</p>
        <div className="sign-row">
          <label className="field">门头照（看得清招牌和店名）<input name="shop_sign_board_pic" type="file" accept="image/*" required /></label>
          <label className="field">店内照（看得出卖什么）<input name="shop_scene_pic" type="file" accept="image/*" required /></label>
        </div>
      </fieldset>

      <fieldset>
        <legend>营业执照（选填）</legend>
        <p className="sign-note">个体户、公司请填写，开通后不限额。个人没有执照可以不填：支付宝可能会要求补执照而退回申请，那时可以改为自己在商家平台签约（不传执照也能签，单笔 ≤ 2000 元、单日 ≤ 20000 元）。</p>
        <div className="sign-row">
          <label className="field">营业执照号<input name="license_no" maxLength={18} placeholder="统一社会信用代码" /></label>
          <label className="field">营业执照照片<input name="business_license_pic" type="file" accept="image/*" /></label>
        </div>
      </fieldset>

      <label className="sign-check">
        <input type="checkbox" name="truthful" value="1" required />
        我确认以上资料和照片真实，并授权 BBpay 代我向支付宝提交「订单码支付」开通申请。
      </label>

      <button className="btn btn-primary" type="submit" disabled={pending}>{pending ? "正在提交到支付宝…" : "提交开通申请"}</button>
      {error && <p className="form-msg err" role="alert">{error}</p>}
      {selfSign && (
        <div className="bind-qr sign-self">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={selfSignQr} width={160} height={160} alt="自助签约二维码" />
          <div className="bind-qr-text">
            <h4>改为自己签约</h4>
            <ol>
              <li>用支付宝扫码，或在电脑上 <a href={selfSignUrl} target="_blank" rel="noopener noreferrer">打开商家平台</a>；</li>
              <li>按页面提示上传门头照、店内照，营业执照可以不传；</li>
              <li>签约后回到「收款账户」扫码绑定，下单用 <code>channel=qr</code>。</li>
            </ol>
          </div>
        </div>
      )}
    </form>
  );
}
