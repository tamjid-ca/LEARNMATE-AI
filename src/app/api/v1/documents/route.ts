import { NextResponse } from 'next/server';
import { AppError } from '@/lib/api/errors';
import { errorEnvelope, okEnvelope } from '@/lib/api/response';
import { resolveActorFromHeaders } from '@/lib/auth/session';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import {
  finalizeBlobUploadForStudent,
  listDocumentsForStudent,
  uploadAndProcessDocumentForStudent,
  uploadBinaryDocumentForStudent,
} from '@/modules/documents/document-service';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    const data = await listDocumentsForStudent(actor);
    return NextResponse.json(okEnvelope(data), { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function POST(request: Request) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    if (actor) {
      enforceRateLimit(`doc-upload:${actor.userId}`, 15, 60_000);
    }

    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const fileEntry = formData.get('file');
      if (!fileEntry || !(fileEntry instanceof File)) {
        throw AppError.validation('Missing uploaded binary file in FormData ("file")');
      }
      const bytes = new Uint8Array(await fileEntry.arrayBuffer());
      const titleField = formData.get('title');
      const title =
        typeof titleField === 'string' && titleField.trim().length >= 2
          ? titleField.trim()
          : fileEntry.name.replace(/\.[^.]+$/, '') || fileEntry.name;

      const mimeFromForm = formData.get('mimeType');
      const lower = fileEntry.name.toLowerCase();
      const inferredMime =
        typeof mimeFromForm === 'string' && mimeFromForm.trim()
          ? mimeFromForm.trim()
          : fileEntry.type ||
            (lower.endsWith('.pdf')
              ? 'application/pdf'
              : lower.endsWith('.docx')
                ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                : 'text/plain');

      const subjectId = formData.get('subjectId');
      const chapterId = formData.get('chapterId');
      const topicId = formData.get('topicId');

      const data = await uploadBinaryDocumentForStudent(
        actor,
        {
          title,
          originalFilename: fileEntry.name,
          mimeType: inferredMime,
          byteSize: bytes.byteLength,
          subjectId: typeof subjectId === 'string' && subjectId ? subjectId : undefined,
          chapterId: typeof chapterId === 'string' && chapterId ? chapterId : undefined,
          topicId: typeof topicId === 'string' && topicId ? topicId : undefined,
        },
        bytes,
      );
      return NextResponse.json(okEnvelope(data), { status: 201 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const data =
      body.mode === 'blob_complete'
        ? await finalizeBlobUploadForStudent(actor, body)
        : await uploadAndProcessDocumentForStudent(actor, body);
    return NextResponse.json(okEnvelope(data), { status: 201 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
