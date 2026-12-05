import type { ApiRequest } from "../network";
export const MAX_RECEIPT_BYTES = 1000000; // Confirmed backend decimal-byte limit.
export const OCR_TIMEOUT_MS = 60000; // Upload + refresh + backend's 30-second provider timeout.
export type ReceiptOcrResult = { text: string; lines: string[]; processingMs: number };
export function assertReceiptOcrEnabled(base: string, enabled: boolean) {
  if (!enabled || !base.startsWith("https://") || new URL(base).hostname === "tallyspendapi-production.up.railway.app")
    throw new Error("Receipt scanning is being updated. You can enter the receipt details manually for now.");
}
export function receiptUploadBody(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_RECEIPT_BYTES) throw new Error("This receipt image is too large. Try a smaller or cropped photo.");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error("Couldn't prepare a JPEG receipt. Please select another image.");
  const body = new FormData();
  body.append("file", { name: "receipt.jpg", type: "image/jpeg", bytes: async () => bytes } as unknown as Blob);
  return body;
}
const cooldowns = new Map<string, number>();
export function clearReceiptOwnerData(owner: string) { cooldowns.delete(owner); }
export function assertReceiptCooldown(owner: string, now = Date.now()) {
  const until = cooldowns.get(owner) || 0;
  if (until > now) throw new Error(`Receipt scanning is temporarily limited. Try again in ${Math.ceil((until - now) / 1000)} seconds.`);
  cooldowns.delete(owner);
}
export async function requestReceiptText(body: FormData, request: ApiRequest, owner?: string) {
  if (owner) assertReceiptCooldown(owner);
  const response = await request("/api/receipts/ocr", { method: "POST", body });
  const data = response.data as { text?: unknown; lines?: unknown; processingMs?: unknown; code?: unknown; message?: unknown } | null;
  if (response.status === 200 && typeof data?.text === "string" && data.text.trim()) {
    const lines = Array.isArray(data.lines) ? data.lines.filter((line): line is string => typeof line === "string") : data.text.split(/\r?\n/).filter(Boolean);
    const processingMs = typeof data.processingMs === "number" && Number.isFinite(data.processingMs) ? data.processingMs : 0;
    return { text: data.text, lines, processingMs };
  }
  if (response.status === 429 && owner) {
    const seconds = response.retryAfter?.trim();
    if (seconds && /^\d+$/.test(seconds) && Number.isSafeInteger(Number(seconds)) && Number(seconds) <= 604800)
      cooldowns.set(owner, Date.now() + Number(seconds) * 1000);
  }
  if ([400,413,422,429,502,503,504].includes(response.status) && typeof data?.message === "string" && data.message.trim()) throw new Error(data.message.slice(0, 500));
  if (response.status === 404 || response.status === 503) throw new Error("Receipt scanning is unavailable right now. You can enter the details manually.");
  throw new Error("Couldn't read this receipt. Try a clearer photo or enter the details manually.");
}
export const compressionSteps = [
  { side: 1600, quality: 0.7 }, { side: 1600, quality: 0.55 },
  { side: 1280, quality: 0.55 }, { side: 1000, quality: 0.5 },
];
export async function compressReceipt(
  encode: (side: number, quality: number) => Promise<Uint8Array>, signal: AbortSignal,
) {
  for (const step of compressionSteps) {
    if (signal.aborted) throw new Error("Receipt scan cancelled.");
    const bytes = await encode(step.side, step.quality);
    if (signal.aborted) throw new Error("Receipt scan cancelled.");
    if (bytes.length && bytes.length <= MAX_RECEIPT_BYTES) return bytes;
  }
  throw new Error("This receipt is still too large. Crop closer to the receipt and try again.");
}
