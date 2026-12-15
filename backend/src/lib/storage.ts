import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { StorageConfig } from "../config/env.ts";

export interface StoredObject {
  body: Buffer;
  mimeType: string;
}

export interface ObjectStorage {
  putObject(key: string, body: Buffer, mimeType: string): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
  deleteObject(key: string): Promise<void>;
}

export function buildExperienceCoverKey(experienceId: string, extension: string): string {
  return `experiences/${experienceId}/cover-${randomUUID()}.${extension}`;
}

export function buildCommunityAvatarKey(communityId: string, extension: string): string {
  return `communities/${communityId}/avatar-${randomUUID()}.${extension}`;
}

export function buildCommunityCoverKey(communityId: string, extension: string): string {
  return `communities/${communityId}/cover-${randomUUID()}.${extension}`;
}

export function buildCommunityPostMediaKey(
  communityId: string,
  postId: string,
  extension: string
): string {
  return `communities/${communityId}/posts/${postId}-${randomUUID()}.${extension}`;
}

export function buildMessageAttachmentKey(
  conversationId: string,
  attachmentId: string,
  extension: string
): string {
  return `messages/${conversationId}/${attachmentId}-${randomUUID()}.${extension}`;
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const named = "name" in error ? String(error.name) : "";
  const status =
    "$metadata" in error &&
    error.$metadata &&
    typeof error.$metadata === "object" &&
    "httpStatusCode" in error.$metadata
      ? Number(error.$metadata.httpStatusCode)
      : undefined;
  return named === "NoSuchKey" || named === "NotFound" || status === 404;
}

export function createNeonStorage(config: StorageConfig): ObjectStorage {
  const client = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async putObject(key: string, body: Buffer, mimeType: string) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: body,
          ContentType: mimeType,
          CacheControl: "private, max-age=300",
        })
      );
    },

    async getObject(key: string) {
      try {
        const result = await client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: key,
          })
        );
        if (!result.Body) return null;
        const bytes = await result.Body.transformToByteArray();
        return {
          body: Buffer.from(bytes),
          mimeType: result.ContentType || "application/octet-stream",
        };
      } catch (error) {
        if (isNotFoundError(error)) return null;
        throw error;
      }
    },

    async deleteObject(key: string) {
      try {
        await client.send(
          new DeleteObjectCommand({
            Bucket: config.bucket,
            Key: key,
          })
        );
      } catch (error) {
        if (isNotFoundError(error)) return;
        throw error;
      }
    },
  };
}
