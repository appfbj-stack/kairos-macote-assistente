import crypto from "node:crypto";

/**
 * Compara segredos/tokens em tempo constante via digest SHA-256 para evitar vazamento por tamanho.
 */
export function safeSecretEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = (a ?? "").trim();
  const right = (b ?? "").trim();
  if (!left || !right) return false;
  const hashA = crypto.createHash("sha256").update(left, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(right, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}
