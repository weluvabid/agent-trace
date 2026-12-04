/**
 * Coordinates execution ownership across tabs and workers where Web Locks are
 * available. The timestamp lease remains the recovery fallback for browsers
 * without the Web Locks API.
 */
function lockManager(): LockManager | undefined {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return undefined;

  return navigator.locks;
}

export async function withExecutionLock<T>(
  executionId: string,
  task: () => Promise<T>,
): Promise<T> {
  const locks = lockManager();

  if (!locks) return task();

  return locks.request(`agenttrace:execution:${executionId}`, { mode: 'exclusive' }, async () =>
    task(),
  );
}

export async function tryWithExecutionLock(
  executionId: string,
  task: () => Promise<boolean>,
): Promise<boolean> {
  const locks = lockManager();

  if (!locks) return task();

  return locks.request(
    `agenttrace:execution:${executionId}`,
    { mode: 'exclusive', ifAvailable: true },
    async (lock) => (lock ? task() : false),
  );
}
