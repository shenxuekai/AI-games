export class RankingRequestError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfter=0) {
    super(message);
  }
}

export async function playRequest<T>(action: string, body?: object): Promise<T> {
  const response = await fetch(`/api/play/${action}`, {
    cache: 'no-store',
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok || !data) {
    const message = typeof data?.error === 'string' ? data.error : '服务暂时无法连接，请稍后重试。';
    throw new RankingRequestError(message, response?.status ?? 0,Number(response?.headers.get('Retry-After')||0));
  }
  return data as T;
}
