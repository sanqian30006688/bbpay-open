/**
 * 兑换码的纯规则（不依赖数据库，方便单测）。
 * 格式 BBP-XXXX-XXXX-XXXX：12 位，字母表去掉了容易看错的 0/O/1/I，约 60 位随机。
 * 数据库只存哈希和前 8 位（BBP-XXXX），码本身只在生成时显示一次。
 */
export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** 用 12 个随机字节生成一个码（每个字节取低 5 位）。 */
export function formatCode(random: Uint8Array): string {
  if (random.length < 12) throw new Error("需要 12 个随机字节");
  const chars = Array.from(random.slice(0, 12), (b) => CODE_ALPHABET[b & 31]);
  return `BBP-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

/** 用户输入的码规范化：去空格和连字符、转大写、把 O/I 当成 0/1 的手误纠正不了就原样；格式不对返回 null。 */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s\-_]/g, "");
  const body = raw.startsWith("BBP") ? raw.slice(3) : raw;
  if (body.length !== 12) return null;
  for (const c of body) if (!CODE_ALPHABET.includes(c)) return null;
  return `BBP-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

export const codePrefix = (code: string) => code.slice(0, 8);

export const MAX_CODES_PER_BATCH = 500;
export const MAX_CODE_MONTHS = 24;

/** 合作方每把密钥每天默认最多生成多少个码（总后台可以改）。 */
export const DEFAULT_PARTNER_DAILY_LIMIT = 100;

/** 合作方传的幂等键：1–128 位，字母、数字和 _ - : . 。同一笔续费要固定用同一个。 */
export function isValidIdempotencyKey(key: unknown): key is string {
  return typeof key === "string" && /^[A-Za-z0-9_:.-]{1,128}$/.test(key);
}

/** 合作方密钥：bbp_partner_ + 随机串。 */
export const PARTNER_KEY_PREFIX = "bbp_partner_";

/** 邮箱脱敏：ab***@example.com。 */
export function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 1) return "***";
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

/**
 * 长期有效的账号：已经开通、没有到期日（平台手动开通的自己人、合作伙伴）。兑换码只给按月的账号续期，
 * 长期账号兑换会被改成按月，所以要拒绝。还没开通的新注册账号（activated_at 为空）也没有到期日，那个要能兑换。
 */
export function isLifetime(activatedAt: Date | string | null, paidUntil: string | null): boolean {
  return activatedAt !== null && paidUntil === null;
}
