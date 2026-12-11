import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64) as Buffer;
  return salt + ":" + key.toString("hex");
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const key = await derive(password, salt, 64) as Buffer;
  const bytes = Buffer.from(expected, "hex");
  return bytes.length === key.length && timingSafeEqual(bytes, key);
}
export const newToken = () => randomBytes(32).toString("hex");
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export function getToken(cookie: string | undefined) {
  return cookie?.split(";").map(x => x.trim()).find(x=>x.startsWith("dm_session="))?.slice(11) || "";
}
