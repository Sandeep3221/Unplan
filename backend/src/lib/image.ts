import sharp from "sharp";
import { AppError } from "./http-error.ts";

export const MAX_COVER_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 6000;
const MAX_IMAGE_PIXELS = 25_000_000;

const supportedFormats = {
  jpeg: { mimeType: "image/jpeg", extension: "jpg" },
  png: { mimeType: "image/png", extension: "png" },
  webp: { mimeType: "image/webp", extension: "webp" },
} as const;

export interface ProcessedImage {
  buffer: Buffer;
  mimeType: string;
  fileSize: number;
  extension: string;
}

export async function processImage(
  input: Buffer,
  options: { outputMaxSide?: number; label?: string } = {}
): Promise<ProcessedImage> {
  const outputMaxSide = options.outputMaxSide ?? 1920;
  const label = options.label ?? "Image";

  if (!input.byteLength || input.byteLength > MAX_COVER_BYTES) {
    throw new AppError(400, "INVALID_IMAGE", `${label} must be between 1 byte and 5 MB.`);
  }

  try {
    const pipeline = sharp(input, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: "error",
    });
    const metadata = await pipeline.metadata();
    const format = metadata.format;

    if (!format || !(format in supportedFormats)) {
      throw new AppError(
        400,
        "UNSUPPORTED_IMAGE_FORMAT",
        `${label} must be a valid JPEG, PNG, or WebP file.`
      );
    }

    if (
      !metadata.width ||
      !metadata.height ||
      metadata.width < 1 ||
      metadata.height < 1 ||
      metadata.width > MAX_IMAGE_DIMENSION ||
      metadata.height > MAX_IMAGE_DIMENSION
    ) {
      throw new AppError(
        400,
        "INVALID_IMAGE_DIMENSIONS",
        `${label} dimensions exceed supported limits.`
      );
    }

    // Re-encoding after rotate() applies EXIF orientation and strips EXIF, GPS, and XMP metadata.
    const resized = pipeline.rotate().resize({
      width: outputMaxSide,
      height: outputMaxSide,
      fit: "inside",
      withoutEnlargement: true,
    });

    let output: Buffer;
    if (format === "jpeg") {
      output = await resized.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
    } else if (format === "png") {
      output = await resized.png({ compressionLevel: 9 }).toBuffer();
    } else {
      output = await resized.webp({ quality: 86 }).toBuffer();
    }

    if (!output.byteLength || output.byteLength > MAX_COVER_BYTES) {
      throw new AppError(400, "INVALID_IMAGE", `Processed ${label.toLowerCase()} exceeds 5 MB limit.`);
    }

    const spec = supportedFormats[format as keyof typeof supportedFormats];
    return {
      buffer: output,
      mimeType: spec.mimeType,
      fileSize: output.byteLength,
      extension: spec.extension,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      400,
      "INVALID_IMAGE",
      `${label} could not be decoded. Upload a valid JPEG, PNG, or WebP image.`
    );
  }
}

export async function processCoverImage(input: Buffer): Promise<ProcessedImage> {
  return processImage(input, { outputMaxSide: 1920, label: "Cover image" });
}
