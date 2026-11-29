/**
 * LearnMate AI — Pluggable Object Storage Abstraction & File Validation
 * Supports Vercel Blob in production (`BLOB_READ_WRITE_TOKEN`) and in-memory/local fallback for tests/dev.
 * Grounded in docs/PROJECT_SRS.md Sections 4.9, 10.2, and 11.
 */

import { del, put } from '@vercel/blob';
import { AppError } from '../api/errors.ts';
import type { DocumentFormat } from '../../types/domain.ts';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB per file

export const ALLOWED_UPLOAD_MIME_TYPES: Record<string, DocumentFormat> = {
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

export interface UploadFileDescriptor {
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  ownerUserId: string;
}

export interface StoredObjectMetadata {
  storageKey: string;
  blobUrl?: string;
  provider: 'vercel_blob' | 'local_disk';
  byteSize: number;
  mimeType: string;
  format: DocumentFormat;
}

export interface StorageAdapter {
  putObject(
    descriptor: UploadFileDescriptor,
    bytes: Uint8Array,
  ): Promise<StoredObjectMetadata>;
  getObjectBytes(storageKeyOrUrl: string): Promise<Uint8Array>;
  deleteObject(storageKeyOrUrl: string): Promise<void>;
}

export function isVercelBlobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

/**
 * Prevents path traversal (`..`), backslash smuggling, and cross-user prefix writes.
 */
export function assertSafeUserStoragePath(storageKey: string, userId: string): string {
  const trimmed = storageKey.trim();
  if (!trimmed || !userId || trimmed.includes('\0') || trimmed.includes('\\') || /[\x00-\x1f\x7f]/.test(trimmed)) {
    throw AppError.forbidden('Invalid or unauthorized storage path.');
  }
  if (trimmed.startsWith('/')) {
    throw AppError.forbidden('Invalid or unauthorized storage path.');
  }
  const segments = trimmed.split('/');
  if (
    segments.length < 4 ||
    segments[0] !== 'users' ||
    segments[1] !== userId ||
    segments[2] !== 'docs' ||
    segments.some((seg) => !seg || seg === '.' || seg === '..')
  ) {
    throw AppError.forbidden('Blob storage path must stay cleanly inside your personal document prefix.');
  }
  return trimmed;
}

/**
 * Ensures Vercel Blob downloads only hit verified HTTPS Vercel Blob storage hosts,
 * preventing SSRF and `BLOB_READ_WRITE_TOKEN` exfiltration to untrusted domains.
 */
export function assertTrustedVercelBlobUrl(blobUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(blobUrl);
  } catch {
    throw AppError.validation('Untrusted blob storage URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw AppError.validation('Untrusted blob storage URL.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host.endsWith('.blob.vercel-storage.com')) {
    throw AppError.validation('Untrusted blob storage URL.');
  }
  return parsed;
}

export function validateUploadDescriptor(descriptor: UploadFileDescriptor): DocumentFormat {
  if (!descriptor.ownerUserId) {
    throw AppError.unauthorized('Upload requires an authenticated owner');
  }
  if (descriptor.byteSize <= 0 || descriptor.byteSize > MAX_UPLOAD_BYTES) {
    throw AppError.validation(
      `File size must be between 1 byte and ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB`,
    );
  }
  const format = ALLOWED_UPLOAD_MIME_TYPES[descriptor.mimeType];
  if (!format) {
    throw AppError.validation('Unsupported file format. Allowed formats: PDF, TXT, DOCX');
  }
  const lowerName = descriptor.originalFilename.toLowerCase();
  if (!lowerName.endsWith(`.${format}`)) {
    throw AppError.validation(`File extension does not match MIME type (${format})`);
  }
  return format;
}

export class VercelBlobStorageAdapter implements StorageAdapter {
  async putObject(
    descriptor: UploadFileDescriptor,
    bytes: Uint8Array,
  ): Promise<StoredObjectMetadata> {
    const format = validateUploadDescriptor(descriptor);
    const sanitizedName = descriptor.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const pathname = `users/${descriptor.ownerUserId}/docs/${Date.now()}-${sanitizedName}`;
    const blob = await put(pathname, Buffer.from(bytes), {
      access: 'public',
      contentType: descriptor.mimeType,
      addRandomSuffix: true,
    });
    return {
      storageKey: blob.pathname,
      blobUrl: blob.url,
      provider: 'vercel_blob',
      byteSize: bytes.byteLength,
      mimeType: descriptor.mimeType,
      format,
    };
  }

  async getObjectBytes(storageKeyOrUrl: string): Promise<Uint8Array> {
    const trustedUrl = assertTrustedVercelBlobUrl(storageKeyOrUrl);
    const headers: Record<string, string> = {};
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(trustedUrl.toString(), { headers });
    if (!response.ok) {
      throw new AppError(
        'INTERNAL_ERROR',
        'Unable to fetch uploaded document bytes from object storage.',
        502,
      );
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  async deleteObject(storageKeyOrUrl: string): Promise<void> {
    if (!storageKeyOrUrl) return;
    await del(storageKeyOrUrl);
  }
}

export class LocalMemoryStorageAdapter implements StorageAdapter {
  private readonly objects = new Map<string, Uint8Array>();

  async putObject(
    descriptor: UploadFileDescriptor,
    bytes: Uint8Array,
  ): Promise<StoredObjectMetadata> {
    const format = validateUploadDescriptor(descriptor);
    const sanitizedName = descriptor.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageKey = `users/${descriptor.ownerUserId}/docs/${Date.now()}-${sanitizedName}`;
    this.objects.set(storageKey, Uint8Array.from(bytes));
    return {
      storageKey,
      provider: 'local_disk',
      byteSize: bytes.byteLength,
      mimeType: descriptor.mimeType,
      format,
    };
  }

  seedObject(storageKey: string, bytes: Uint8Array): void {
    this.objects.set(storageKey, Uint8Array.from(bytes));
  }

  async getObjectBytes(storageKeyOrUrl: string): Promise<Uint8Array> {
    const found = this.objects.get(storageKeyOrUrl);
    if (!found) {
      throw AppError.notFound('Stored document payload');
    }
    return Uint8Array.from(found);
  }

  async deleteObject(storageKeyOrUrl: string): Promise<void> {
    this.objects.delete(storageKeyOrUrl);
  }
}

let activeStorageAdapterOverride: StorageAdapter | null = null;
let fallbackMemoryStorageAdapter: LocalMemoryStorageAdapter | null = null;

export function setActiveStorageAdapter(adapter: StorageAdapter | null): void {
  activeStorageAdapterOverride = adapter;
}

export function getActiveStorageAdapter(): StorageAdapter {
  if (activeStorageAdapterOverride) {
    return activeStorageAdapterOverride;
  }
  if (isVercelBlobConfigured()) {
    return new VercelBlobStorageAdapter();
  }
  if (!fallbackMemoryStorageAdapter) {
    fallbackMemoryStorageAdapter = new LocalMemoryStorageAdapter();
  }
  return fallbackMemoryStorageAdapter;
}
