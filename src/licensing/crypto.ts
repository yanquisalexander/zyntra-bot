import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "../server/env.js";

/**
 * La key se guarda cifrada: hay que revalidarla periódicamente, así que no
 * sirve un hash. AES-256-GCM con clave derivada de SESSION_SECRET (obligatorio,
 * >= 32 chars). Formato: `iv.tag.ciphertext` en base64url.
 */
function key(): Buffer {
  return createHash("sha256").update(env.SESSION_SECRET).digest();
}

export function encryptSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString("base64url")).join(".");
}

export function decryptSecret(payload: string | null): string | null {
  if (!payload) return null;
  try {
    const [iv, tag, data] = payload.split(".").map((s) => Buffer.from(s, "base64url"));
    if (!iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
