import { NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { errorEnvelope } from '@/lib/api/response';
import { requireAuth } from '@/lib/auth/rbac';
import { resolveActorFromHeaders } from '@/lib/auth/session';
import { AppError } from '@/lib/api/errors';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  isVercelBlobConfigured,
  MAX_UPLOAD_BYTES,
} from '@/lib/storage/adapter';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    const verified = requireAuth(actor);

    if (!isVercelBlobConfigured()) {
      throw AppError.validation(
        'Vercel Blob token is not configured in this environment. Use multipart direct upload instead.',
      );
    }

    const body = (await request.json()) as HandleUploadBody;
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(`users/${verified.userId}/docs/`)) {
          throw AppError.forbidden('Blob uploads must target your user document prefix.');
        }
        return {
          allowedContentTypes: Object.keys(ALLOWED_UPLOAD_MIME_TYPES),
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ userId: verified.userId }),
        };
      },
    });

    return NextResponse.json(jsonResponse, { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
