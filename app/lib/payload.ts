import { gunzipSync, gzipSync } from "node:zlib";

const PREFIX = "gz:";

export function encodePayload(payload: unknown): string {
  const json = JSON.stringify(payload);
  if (json.length < 512) {
    return json;
  }
  return PREFIX + gzipSync(Buffer.from(json, "utf8")).toString("base64");
}

export function decodePayload<T = unknown>(stored: string): T {
  if (stored.startsWith(PREFIX)) {
    const buf = gunzipSync(Buffer.from(stored.slice(PREFIX.length), "base64"));
    return JSON.parse(buf.toString("utf8")) as T;
  }
  return JSON.parse(stored) as T;
}
