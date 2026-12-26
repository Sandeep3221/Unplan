const smallEnoughBytes = 800 * 1024;

/**
 * Scales a camera photo down before upload, which saves mobile data and keeps large
 * originals under the upload limit. Returns the original if the browser cannot decode it.
 */
export async function shrinkPhoto(file: File, maxSide: number): Promise<File> {
  if (file.size <= smallEnoughBytes || (file.type !== "image/jpeg" && file.type !== "image/webp")) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
