import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

export const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

export async function api<T>(
  path: string,
  options: RequestInit = {},
  memberId?: string,
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memberId) {
    headers['x-member-id'] = memberId;
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}
