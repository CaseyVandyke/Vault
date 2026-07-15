import crypto from "node:crypto";

// The master password is the encryption key's only source: scrypt stretches
// it (with a per-user random salt) into a 256-bit AES key. Nothing derived
// from it is ever written to disk — forget the password, lose the vault.

export const newSalt = () => crypto.randomBytes(16).toString("hex");

export const deriveKey = (password, saltHex) =>
  crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 32);

// AES-256-GCM: authenticated, so tampered ciphertext fails to decrypt
// instead of silently returning garbage. Stored as base64(iv|tag|data).
export function encrypt(key, text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decrypt(key, blob) {
  const buf = Buffer.from(blob, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
}
