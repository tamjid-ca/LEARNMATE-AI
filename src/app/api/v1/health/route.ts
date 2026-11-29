import { NextResponse } from 'next/server';
import { okEnvelope } from '@/lib/api/response';
import { buildHealthReadinessReport } from '@/lib/health/readiness';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const deep = url.searchParams.get('deep') === '1';
  const report = await buildHealthReadinessReport({ deep });
  const statusCode = report.status === 'ok' ? 200 : 503;

  return NextResponse.json(okEnvelope(report), {
    status: statusCode,
    headers: { 'Cache-Control': 'no-store' },
  });
}
