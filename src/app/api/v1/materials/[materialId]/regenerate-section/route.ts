import { NextResponse } from 'next/server';
import { errorEnvelope, okEnvelope } from '@/lib/api/response';
import { resolveActorFromHeaders } from '@/lib/auth/session';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { regenerateMaterialSectionForStudent } from '@/modules/tutor/tutor-materials-service';

export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ materialId: string }> },
) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    if (actor) {
      enforceRateLimit(`materials-regen:${actor.userId}`, 30, 60_000);
    }
    const { materialId } = await context.params;
    const body = await request.json();
    const data = await regenerateMaterialSectionForStudent(actor, materialId, body);
    return NextResponse.json(okEnvelope(data), { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
