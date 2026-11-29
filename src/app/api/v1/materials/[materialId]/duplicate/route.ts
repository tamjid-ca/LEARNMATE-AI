import { NextResponse } from 'next/server';
import { errorEnvelope, okEnvelope } from '@/lib/api/response';
import { resolveActorFromHeaders } from '@/lib/auth/session';
import { duplicateLearningMaterialForStudent } from '@/modules/tutor/tutor-materials-service';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ materialId: string }> },
) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    const { materialId } = await context.params;
    let body: unknown = {};
    try {
      const rawText = await request.text();
      if (rawText.trim().length > 0) {
        body = JSON.parse(rawText);
      }
    } catch {
      body = {};
    }
    const data = await duplicateLearningMaterialForStudent(actor, materialId, body);
    return NextResponse.json(okEnvelope(data), { status: 201 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
