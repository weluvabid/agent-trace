import { getCache } from '@vercel/functions';

const CACHE_NAMESPACE = 'agenttrace:groq:v1';
const QUOTA_TTL_SECONDS = 15 * 60;
const DAILY_RESERVE_RATIO = 0.25;

interface QuotaSnapshot {
  readonly dailyLimit: number;
  readonly dailyRemaining: number;
  readonly dailyResetAt?: number;
  readonly tokenLimit: number;
  readonly tokenRemaining: number;
  readonly tokenResetAt?: number;
  readonly observedAt: number;
}

interface AvailabilityState {
  readonly unavailableUntil: number;
  readonly reason: string;
}

export interface GroqProtectionDecision {
  readonly allowed: boolean;
  readonly code?:
    'GROQ_DAILY_RESERVE_REACHED' | 'GROQ_TOKEN_LIMIT' | 'GROQ_TEMPORARILY_UNAVAILABLE';
  readonly retryAfterSeconds?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAvailabilityState(value: unknown): value is AvailabilityState {
  return (
    isRecord(value) &&
    typeof value.unavailableUntil === 'number' &&
    Number.isFinite(value.unavailableUntil) &&
    typeof value.reason === 'string'
  );
}

function isQuotaSnapshot(value: unknown): value is QuotaSnapshot {
  return (
    isRecord(value) &&
    typeof value.dailyLimit === 'number' &&
    Number.isFinite(value.dailyLimit) &&
    typeof value.dailyRemaining === 'number' &&
    Number.isFinite(value.dailyRemaining) &&
    typeof value.tokenLimit === 'number' &&
    Number.isFinite(value.tokenLimit) &&
    typeof value.tokenRemaining === 'number' &&
    Number.isFinite(value.tokenRemaining) &&
    typeof value.observedAt === 'number' &&
    Number.isFinite(value.observedAt) &&
    (value.dailyResetAt === undefined || typeof value.dailyResetAt === 'number') &&
    (value.tokenResetAt === undefined || typeof value.tokenResetAt === 'number')
  );
}

function parseDuration(value: string | null): number | undefined {
  if (!value) return undefined;

  const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];

  if (parts.length === 0) return undefined;

  const multipliers: Record<string, number> = { ms: 0.001, s: 1, m: 60, h: 3600 };

  return parts.reduce((total, part) => total + Number(part[1]) * multipliers[part[2]], 0);
}

function positiveNumber(value: string | null): number | undefined {
  if (value === null) return undefined;

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function resetAt(value: string | null, now: number): number | undefined {
  const seconds = parseDuration(value);

  return seconds === undefined ? undefined : now + seconds * 1000;
}

export async function checkGroqProtection(): Promise<GroqProtectionDecision> {
  const cache = getCache({ namespace: CACHE_NAMESPACE });
  const now = Date.now();
  const cachedAvailability: unknown = await cache.get('availability');
  const availability = isAvailabilityState(cachedAvailability) ? cachedAvailability : undefined;

  if (availability && availability.unavailableUntil > now) {
    return {
      allowed: false,
      code: 'GROQ_TEMPORARILY_UNAVAILABLE',
      retryAfterSeconds: Math.max(1, Math.ceil((availability.unavailableUntil - now) / 1000)),
    };
  }

  const cachedQuota: unknown = await cache.get('quota');
  const quota = isQuotaSnapshot(cachedQuota) ? cachedQuota : undefined;

  if (quota) {
    if (quota.dailyLimit > 0 && quota.dailyRemaining / quota.dailyLimit <= DAILY_RESERVE_RATIO) {
      return {
        allowed: false,
        code: 'GROQ_DAILY_RESERVE_REACHED',
        retryAfterSeconds: quota.dailyResetAt
          ? Math.max(1, Math.ceil((quota.dailyResetAt - now) / 1000))
          : undefined,
      };
    }

    if (quota.tokenRemaining <= 0) {
      return {
        allowed: false,
        code: 'GROQ_TOKEN_LIMIT',
        retryAfterSeconds:
          quota.tokenResetAt && quota.tokenResetAt > now
            ? Math.max(1, Math.ceil((quota.tokenResetAt - now) / 1000))
            : 30,
      };
    }
  }

  return { allowed: true };
}

export async function recordGroqResponse(headers: Headers): Promise<void> {
  const now = Date.now();
  const dailyLimit = positiveNumber(headers.get('x-ratelimit-limit-requests'));
  const dailyRemaining = positiveNumber(headers.get('x-ratelimit-remaining-requests'));
  const tokenLimit = positiveNumber(headers.get('x-ratelimit-limit-tokens'));
  const tokenRemaining = positiveNumber(headers.get('x-ratelimit-remaining-tokens'));

  if (
    dailyLimit !== undefined &&
    dailyRemaining !== undefined &&
    tokenLimit !== undefined &&
    tokenRemaining !== undefined
  ) {
    const snapshot: QuotaSnapshot = {
      dailyLimit,
      dailyRemaining,
      dailyResetAt: resetAt(headers.get('x-ratelimit-reset-requests'), now),
      tokenLimit,
      tokenRemaining,
      tokenResetAt: resetAt(headers.get('x-ratelimit-reset-tokens'), now),
      observedAt: now,
    };

    await getCache({ namespace: CACHE_NAMESPACE }).set('quota', snapshot, {
      ttl: QUOTA_TTL_SECONDS,
      name: 'Groq quota snapshot',
    });
  }
}

export async function markGroqUnavailable(
  reason: string,
  retryAfterSeconds: number,
): Promise<void> {
  const duration = Math.min(Math.max(retryAfterSeconds, 5), 15 * 60);

  await getCache({ namespace: CACHE_NAMESPACE }).set(
    'availability',
    { unavailableUntil: Date.now() + duration * 1000, reason } satisfies AvailabilityState,
    { ttl: duration, name: 'Groq availability' },
  );
}

export function getRetryAfterSeconds(headers: Headers, status: number): number {
  const retryAfter = positiveNumber(headers.get('retry-after'));

  if (retryAfter !== undefined) return Math.max(1, Math.ceil(retryAfter));

  return status === 429 ? 60 : 30;
}
