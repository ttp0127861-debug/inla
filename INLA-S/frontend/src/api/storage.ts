import { apiJsonRequest } from "./http";

export type PresignAction = "put" | "get" | "delete";

export class StorageError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "StorageError";
    this.status = status;
  }
}

export function attachmentsBucket(): string {
  const bucket = (import.meta.env.VITE_ATTACHMENTS_BUCKET || "").trim();
  if (!bucket) throw new Error("Chưa cấu hình VITE_ATTACHMENTS_BUCKET.");
  return bucket;
}

export type PresignResponse = { url: string; expiresInSeconds: number; method?: string };

export async function presignStorage(body: {
  action: PresignAction;
  objectKey: string;
  contentType?: string;
  contentLength?: number;
}): Promise<PresignResponse> {
  const bucket = attachmentsBucket();
  return await apiJsonRequest<PresignResponse>("/storage/presign", {
    method: "POST",
    body: JSON.stringify({ ...body, bucket }),
    redirectOnForbidden: false,
  });
}

async function s3Fetch(url: string, init: RequestInit): Promise<Response> {
  try {
    // Không gửi Authorization tới S3.
    return await fetch(url, init);
  } catch {
    throw new StorageError(0, "Không kết nối được kho lưu trữ.");
  }
}

export async function putObjectToS3(objectKey: string, file: File, contentType: string): Promise<void> {
  const { url } = await presignStorage({ action: "put", objectKey, contentType, contentLength: file.size });
  const res = await s3Fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body: file });
  if (!res.ok) throw new StorageError(res.status, "Tải tệp lên không thành công.");
}

export async function deleteObjectFromS3(objectKey: string): Promise<void> {
  const { url } = await presignStorage({ action: "delete", objectKey });
  const res = await s3Fetch(url, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new StorageError(res.status, "Xóa tệp không thành công.");
}

export async function presignedDownloadUrl(objectKey: string): Promise<string> {
  const { url } = await presignStorage({ action: "get", objectKey });
  return url;
}
