/**
 * 密码哈希和随机令牌（纯函数，只依赖 node:crypto，方便单元测试）。
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

/** 密码哈希，格式：scrypt$N$r$p$salt$hash（base64url）。 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64url"), hash.toString("base64url")].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const [algo, N, r, p, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(password, Buffer.from(salt, "base64url"), expected.length, {
    N: Number(N), r: Number(r), p: Number(p),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** 随机令牌（base64url），用于会话和 API Key。 */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** 只存令牌的哈希：数据库泄露也拿不到可用的会话或 API Key。 */
export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** API Key：bbp_test_xxx（沙箱）/ bbp_live_xxx（正式）。 */
export function newApiKey(live: boolean): { key: string; prefix: string } {
  const key = `bbp_${live ? "live" : "test"}_${randomToken(24)}`;
  return { key, prefix: key.slice(0, 13) };
}

/** 注册信息校验，返回错误文案或 null。 */
export function validateSignup(input: { email: string; password: string; name: string }): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return "邮箱格式不对";
  if (input.password.length < 8) return "密码至少 8 位";
  if (input.password.length > 128) return "密码太长了";
  if (!input.name.trim()) return "请填写店铺或网站名称";
  if (input.name.length > 60) return "名称最多 60 个字";
  return null;
}

/** 密码规则（注册、设置密码共用），返回错误文案或 null。 */
export function validatePassword(password: string): string | null {
  if (password.length < 8) return "密码至少 8 位";
  if (password.length > 128) return "密码太长了";
  return null;
}

/** 邀请注册的商户还没设密码，库里放这个占位值（不是 scrypt 格式，verifyPassword 永远失败）。 */
export const PENDING_PASSWORD = "pending-invite";
