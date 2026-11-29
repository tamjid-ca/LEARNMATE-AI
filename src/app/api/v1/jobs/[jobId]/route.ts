import { NextResponse } from 'next/server';
import { AppError } from '@/lib/api/errors';
import { errorEnvelope, okEnvelope } from '@/lib/api/response';
import { resolveActorFromHeaders } from '@/lib/auth/session';
import { patchAiJobSchema } from '@/lib/validators/ai-harness';
import {
  cancelAIJobForUser,
  getAIJobForUser,
  retryAIJobForUser,
} from '@/modules/ai/harness/job-worker';

export const runtime = 'nodejs';

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    const { jobId } = await context.params;
    const data = await getAIJobForUser(actor, jobId);
    return NextResponse.json(okEnvelope(data), { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  try {
    const actor = resolveActorFromHeaders(request.headers);
    const { jobId } = await context.params;
    const rawBody = await request.json();
    const parsed = patchAiJobSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw AppError.validation('Invalid AI job action payload', parsed.error.flatten());
    }

    const data =
      parsed.data.action === 'cancel'
        ? await cancelAIJobForUser(actor, jobId)
        : await retryAIJobForUser(actor, jobId);
    return NextResponse.json(okEnvelope(data), { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
