import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CATEGORIES, categoryName, isFinalStatus, productStatusLabel, signErrorHint, statusLabel, validatePhoto, validateSignInput,
  type SignInput,
} from "./rules.ts";

const ok: SignInput = {
  account: "13800138000", contactName: "张三", contactMobile: "13800138000", contactEmail: "a@b.com",
  shopName: "张三小吃", mccCode: "A0001_B0006", provinceCode: "440000", cityCode: "440300", districtCode: "440305",
  address: "南山区科技园 10 号", hasLicensePic: false,
};

test("资料齐全通过；营业执照选填", () => {
  assert.equal(validateSignInput(ok), null);
  assert.equal(validateSignInput({ ...ok, account: "2088123412341234" }), null);
  assert.equal(validateSignInput({ ...ok, account: "a@b.com" }), null);
  assert.equal(validateSignInput({ ...ok, licenseNo: "91330100MA2XXXXX1X", hasLicensePic: true }), null);
});

test("常见错误", () => {
  assert.match(validateSignInput({ ...ok, account: "abc" })!, /手机号或邮箱/);
  assert.match(validateSignInput({ ...ok, contactMobile: "12345" })!, /11 位/);
  assert.match(validateSignInput({ ...ok, shopName: "123" })!, /数字或符号/);
  assert.match(validateSignInput({ ...ok, mccCode: "A0008_B0001" })!, /类目/);
  assert.match(validateSignInput({ ...ok, cityCode: "110100" })!, /不匹配/);
  assert.match(validateSignInput({ ...ok, address: "无" })!, /详细地址/);
  assert.match(validateSignInput({ ...ok, licenseNo: "91330100MA2XXXXX1X" })!, /营业执照照片/);
  assert.match(validateSignInput({ ...ok, hasLicensePic: true })!, /营业执照号/);
});

test("照片：大小和格式", () => {
  assert.match(validatePhoto("门头照", null, true)!, /请上传门头照/);
  assert.equal(validatePhoto("营业执照照片", null, false), null);
  assert.match(validatePhoto("门头照", { size: 1000, type: "image/jpeg" }, true)!, /太小/);
  assert.match(validatePhoto("门头照", { size: 6 * 1024 * 1024, type: "image/jpeg" }, true)!, /5MB/);
  assert.match(validatePhoto("门头照", { size: 50_000, type: "image/heic" }, true)!, /格式/);
  assert.equal(validatePhoto("门头照", { size: 50_000, type: "image/png" }, true), null);
});

test("经营类目编码都是「一级_二级」格式且不重复", () => {
  const codes = CATEGORIES.flatMap((g) => g.items.map(([c]) => c));
  assert.equal(new Set(codes).size, codes.length);
  for (const c of codes) assert.match(c, /^A\d{4}_B\d{4}$/);
  assert.equal(categoryName("A0001_B0006"), "餐饮 · 小吃/熟食");
  assert.equal(categoryName("X"), null);
});

test("申请单状态", () => {
  assert.equal(isFinalStatus("MERCHANT_AUDITING"), false);
  assert.equal(isFinalStatus("MERCHANT_CONFIRM"), false);
  assert.equal(isFinalStatus("MERCHANT_CONFIRM_SUCCESS"), true);
  assert.equal(isFinalStatus("MERCHANT_APPLY_ORDER_CANCELED"), true);
  assert.equal(statusLabel("MERCHANT_CONFIRM").text, "待你确认");
  assert.match(productStatusLabel("restrictValid")!, /2000/);
  assert.equal(productStatusLabel(undefined), null);
});

test("错误提示：缺营业执照、权限没开好时建议自助签约", () => {
  const lic = signErrorHint("40004", "isv.INVALID_PARAMETER", "business_license_pic不能为空");
  assert.equal(lic.selfSign, true);
  assert.match(lic.message, /营业执照/);
  const perm = signErrorHint("40004", "ISV_APP_NO_ORDER_PACKAGE", "第三方应用没有挂载该功能包");
  assert.equal(perm.ops, true);
  assert.equal(perm.selfSign, true);
  assert.match(signErrorHint("40004", "MERCHANT_IS_NOT_EXIST", "").message, /找不到/);
  assert.equal(signErrorHint("40004", "ANT_PRODUCT_CONFLICT", "").selfSign, false);
  assert.match(signErrorHint("40004", "SOMETHING_NEW", "奇怪的错误").message, /奇怪的错误/);
});

test("地区数据：6 位编码，省市区前缀一致", () => {
  const data = JSON.parse(readFileSync(new URL("../../../public/data/regions.json", import.meta.url), "utf8")) as
    [string, string, [string, string, [string, string][]][]][];
  assert.ok(data.length >= 31);
  for (const [p, , cities] of data) {
    assert.match(p, /^\d{2}0000$/);
    for (const [c, , districts] of cities) {
      assert.equal(c.slice(0, 2), p.slice(0, 2));
      assert.ok(districts.length > 0, c);
      for (const [d] of districts) {
        assert.match(d, /^\d{6}$/);
        assert.equal(d.slice(0, 2), p.slice(0, 2));
      }
    }
  }
  const sz = data.find((p) => p[0] === "440000")![2].find((c) => c[0] === "440300")!;
  assert.ok(sz[2].some(([d, n]) => d === "440305" && n === "南山区"));
});
