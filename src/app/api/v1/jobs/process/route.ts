import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { AppError } from '@/lib/api/errors';
import { errorEnvelope, okEnvelope } from '@/lib/api/response';
import { requireAuth } from '@/lib/auth/rbac';
import { resolveActorFromHeaders } from '@/lib/auth/session';
import { processJobsSchema } from '@/lib/validators/ai-harness';
import { processDueJobs } from '@/modules/ai/harness/job-worker';

export const runtime = 'nodejs';

function isAuthorizedCronRequest(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handleProcessRequest(request: Request, rawInput: unknown) {
  const cronAuthorized = isAuthorizedCronRequest(request);
  const actor = resolveActorFromHeaders(request.headers);

  if (!cronAuthorized && !actor) {
    requireAuth(null);
  }

  const parsed = processJobsSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw AppError.validation('Invalid worker process parameters', parsed.error.flatten());
  }

  const userIdFilter =
    cronAuthorized || actor?.role === 'admin' ? undefined : actor?.userId;

  return processDueJobs({
    limit: parsed.data.limit,
    jobId: parsed.data.jobId,
    userId: userIdFilter,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const data = await handleProcessRequest(request, body);
    return NextResponse.json(okEnvelope(data), { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = Object.fromEntries(url.searchParams.entries());
    const data = await handleProcessRequest(request, query);
    return NextResponse.json(okEnvelope(data), { status: 200 });
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
