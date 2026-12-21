import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify a Shopify webhook HMAC.
 * Shopify signs the raw request body with the app's API secret using
 * HMAC-SHA256 and sends the Base64 digest in X-Shopify-Hmac-Sha256.
 */
export function verifyShopifyHmac(
  rawBody: string | Buffer,
  hmacHeader: string | null | undefined,
  secret: string,
): boolean {
  if (!hmacHeader || !secret) {
    return false;
  }

  const digest = createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");

  const digestBuffer = Buffer.from(digest);
  const headerBuffer = Buffer.from(hmacHeader);

  if (digestBuffer.length !== headerBuffer.length) {
    return false;
  }

  return timingSafeEqual(digestBuffer, headerBuffer);
}

export function signShopifyHmac(
  rawBody: string | Buffer,
  secret: string,
): string {
  return createHmac("sha256", secret).update(rawBody).digest("base64");
}

export function verifyCronSignature(options: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  maxAgeMs?: number;
}): boolean {
  const { secret, timestamp, signature, maxAgeMs = 5 * 60 * 1000 } = options;
  if (!secret || !timestamp || !signature) {
    return false;
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > maxAgeMs) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}`)
    .digest("hex");

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== actualBuffer.length) {
    return false;
  }
  return timingSafeEqual(expectedBuffer, actualBuffer);
}

export function signCronTimestamp(secret: string, timestamp: number): string {
  return createHmac("sha256", secret).update(String(timestamp)).digest("hex");
}
