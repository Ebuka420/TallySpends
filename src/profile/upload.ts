import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export type ProfilePhoto = { uri: string; name: string; type: string; width?: number; height?: number };

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export function validateAvatarBytes(bytes: Uint8Array, type: string): string {
  if (!bytes.length) throw new Error("Couldn't read this photo. Please select it again.");
  if (bytes.length > MAX_AVATAR_BYTES) throw new Error("This photo is too large. Choose an image smaller than 5 MB.");
  const normalized = type.trim().toLowerCase();
  if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(normalized)) {
    throw new Error("The server doesn't accept this photo format. Try a JPEG, PNG or WEBP image.");
  }
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (!jpeg && !png && !webp) throw new Error("This file isn't a valid JPEG, PNG or WEBP image.");
  return normalized === "image/jpg" ? "image/jpeg" : normalized;
}

/** Prepare bytes before networking so local iOS file errors aren't reported as offline. */
export async function preparePhotoUpload(photo: ProfilePhoto): Promise<FormData> {
  try {
    const file = new File(photo.uri);
    if (!file.exists || file.size === 0) throw new Error("Unreadable photo");
    const bytes = await file.bytes();
    const type = validateAvatarBytes(bytes, photo.type || file.type || "");
    const context = ImageManipulator.manipulate(photo.uri);
    let rendered: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
    let temporary: File | undefined;
    let uploadBytes = bytes;
    try {
      if (typeof photo.width === "number" && typeof photo.height === "number"
        && Math.max(photo.width, photo.height) > 1024) {
        context.resize(photo.width >= photo.height ? { width: 1024 } : { height: 1024 });
      }
      rendered = await context.renderAsync();
      const result = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: false });
      temporary = new File(result.uri);
      uploadBytes = await temporary.bytes();
      validateAvatarBytes(uploadBytes, "image/jpeg");
    } finally {
      if (temporary && temporary.uri !== photo.uri) { try { temporary.delete(); } catch { /* Cleanup is best effort. */ } }
      rendered?.release(); context.release();
    }
    // Expo's installed multipart converter accepts byte-backed file parts.
    // Use explicit metadata rather than asking it to inspect a native File lazily.
    // A generic filename also avoids sending the user's original photo filename.
    const attachment = { name: "profile.jpg", type: "image/jpeg", bytes: async () => uploadBytes };
    const body = new FormData();
    body.append("file", attachment as unknown as Blob);
    return body;
  } catch {
    throw new Error("Couldn't read or prepare that photo. Please select it again, or try a JPEG or PNG image.");
  }
}
