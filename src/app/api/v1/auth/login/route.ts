import { NextResponse } from 'next/server';
import { errorEnvelope, okEnvelope } from '@/lib/api/response';
import {
  DEFAULT_SESSION_TTL_SECONDS,
  buildSessionCookieHeader,
  isHttpsRequest,
} from '@/lib/auth/session';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { loginWithPassword } from '@/modules/auth/auth-service';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for') ?? 'local';
    enforceRateLimit(`auth:login:${ip}`, 15, 60_000);

    const body = await request.json();
    const result = await loginWithPassword(body);

    const response = NextResponse.json(okEnvelope({ user: result.user }), { status: 200 });
    response.headers.set(
      'Set-Cookie',
      buildSessionCookieHeader(
        result.sessionToken,
        DEFAULT_SESSION_TTL_SECONDS,
        isHttpsRequest(request),
      ),
    );
    return response;
  } catch (err) {
    const { statusCode, body } = errorEnvelope(err);
    return NextResponse.json(body, { status: statusCode });
  }
}
