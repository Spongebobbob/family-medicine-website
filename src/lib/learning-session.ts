import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const learningCookie = "fmdoc_learning";
export const learningUsername = "fmdoc";
export const sessionSeconds = 12 * 60 * 60;
const hashPattern = /^[a-f0-9]{64}:[a-f0-9]{64}$/;

export function createPasswordHash(password: string) {
  if (!password || password.length > 128) throw new Error("Password must contain 1–128 characters");
  const salt = randomBytes(32).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}

export function accessConfigured(hash: string | undefined): hash is string {
  return typeof hash === "string" && hashPattern.test(hash);
}

export function checkPassword(password: string, hash: string | undefined) {
  if (!accessConfigured(hash) || !password || password.length > 128) return false;
  const [salt, expected] = hash.split(":");
  return timingSafeEqual(scryptSync(password, salt, 32), Buffer.from(expected, "hex"));
}

function signature(payload: string, hash: string) {
  return createHmac("sha256", hash).update(`fmdoc-learning-v1:${payload}`).digest("base64url");
}

export function createSession(hash: string, now = Date.now()) {
  if (!accessConfigured(hash)) throw new Error("Learning access is not configured");
  const payload = `${Math.floor(now / 1000) + sessionSeconds}.${randomBytes(24).toString("hex")}`;
  return `${payload}.${signature(payload, hash)}`;
}

export function validSession(token: string | undefined, hash: string | undefined, now = Date.now()) {
  if (!accessConfigured(hash) || !token || token.length > 160) return false;
  const match = /^(\d{10})\.([a-f0-9]{48})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return false;
  const remaining = Number(match[1]) - Math.floor(now / 1000);
  if (remaining <= 0 || remaining > sessionSeconds) return false;
  const expected = signature(`${match[1]}.${match[2]}`, hash);
  return timingSafeEqual(Buffer.from(match[3]), Buffer.from(expected));
}

export function safeLearningPath(value: string | null | undefined) {
  // Only canonical resource paths; never accept arbitrary redirect URLs or escapes.
  return value && /^\/learning\/(?:[a-zA-Z0-9_-]+\/){0,2}$/.test(value) ? value : "/learning/";
}
