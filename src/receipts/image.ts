import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { compressReceipt } from "./ocr";
export async function prepareReceiptBytes(image: { uri: string; width: number; height: number }, signal: AbortSignal) {
  if (!Number.isFinite(image.width) || !Number.isFinite(image.height) || image.width <= 0 || image.height <= 0) throw new Error("Couldn't read the image dimensions. Select another photo.");
  if (image.width > 4000 || image.height > 4000) throw new Error("This receipt image is too large. Select or crop an image under 4000 × 4000 pixels.");
  return compressReceipt(async (side, quality) => {
    const context = ImageManipulator.manipulate(image.uri);
    let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
    let temporary: File | undefined;
    try {
      if (Math.max(image.width, image.height) > side) context.resize(image.width >= image.height ? { width: side } : { height: side });
      rendered = await context.renderAsync();
      const result = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: false });
      temporary = new File(result.uri);
      return await temporary.bytes();
    } finally {
      // Delete only files created by the encoder, never the selected source image.
      if (temporary && temporary.uri !== image.uri) { try { temporary.delete(); } catch { /* OS cache cleanup remains a fallback. */ } }
      rendered?.release(); context.release();
    }
  }, signal);
}
