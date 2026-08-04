/**
 * AES-256-GCM encryption utilities for storing sensitive credentials.
 * The ENCRYPTION_KEY env var must be a 64-character hex string (32 bytes).
 */
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { logger } from "./logger";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96-bit IV for GCM
const AUTH_TAG_LENGTH = 16;

/**
 * Thrown when stored ciphertext cannot be decrypted — typically because
 * ENCRYPTION_KEY was rotated after the value was stored.
 * Callers should surface a "re-connect this project" prompt, not a 500.
 */
export class DecryptionError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = "DecryptionError";
  }
}

function getKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    logger.error("ENCRYPTION_KEY must be a 64-character hex string (32 bytes)");
    throw new Error("ENCRYPTION_KEY is not configured correctly");
  }
  return Buffer.from(hex, "hex");
}

/**
 * Encrypts a plaintext string.
 * Returns a base64-encoded string: iv:authTag:ciphertext
 */
export function encrypt(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // Format: base64(iv) : base64(authTag) : base64(ciphertext)
  return [
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Decrypts a string produced by encrypt().
 * Returns the original plaintext.
 *
 * @throws {DecryptionError} if the ciphertext cannot be decrypted — e.g. after
 *   an ENCRYPTION_KEY rotation. Callers should catch this and prompt the user
 *   to re-connect the project rather than returning a 500.
 */
export function decrypt(ciphertext: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new DecryptionError(
      "Invalid ciphertext format — the stored value may be corrupt or was encrypted with a different key",
    );
  }

  const [ivB64, authTagB64, encryptedB64] = parts;

  let key: Buffer;
  try {
    key = getKey();
  } catch (err) {
    throw new DecryptionError("ENCRYPTION_KEY is not configured correctly", err);
  }

  try {
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(authTagB64, "base64");
    const encrypted = Buffer.from(encryptedB64, "base64");

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);

    return decrypted.toString("utf8");
  } catch (err) {
    // GCM auth-tag failure means the key is wrong or data is corrupt.
    throw new DecryptionError(
      "Failed to decrypt stored credential — ENCRYPTION_KEY may have been rotated. Re-connect this project to store new credentials.",
      err,
    );
  }
}

/**
 * Re-encrypts a ciphertext that was encrypted with `oldKey` using the current
 * ENCRYPTION_KEY.  Used during key rotation.
 *
 * @throws {DecryptionError} if oldKey cannot decrypt the stored value.
 */
export function reEncrypt(ciphertext: string, oldKeyHex: string): string {
  if (!oldKeyHex || oldKeyHex.length !== 64) {
    throw new Error("oldKeyHex must be a 64-character hex string (32 bytes)");
  }

  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new DecryptionError(
      "Invalid ciphertext format — cannot re-encrypt",
    );
  }

  const [ivB64, authTagB64, encryptedB64] = parts;

  try {
    const oldKey = Buffer.from(oldKeyHex, "hex");
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(authTagB64, "base64");
    const encrypted = Buffer.from(encryptedB64, "base64");

    const decipher = createDecipheriv(ALGORITHM, oldKey, iv);
    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");

    return encrypt(plaintext);
  } catch (err) {
    throw new DecryptionError(
      "Failed to decrypt with the provided old key during re-encryption",
      err,
    );
  }
}
