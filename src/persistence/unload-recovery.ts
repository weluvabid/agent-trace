import { cancelExecutionsAfterPageUnload } from './database';

const MARKER_PREFIX = 'agenttrace:page-unload:';
const TAB_ID_KEY = 'agenttrace:tab-id';

interface UnloadMarker {
  readonly version: 1;
  readonly executionIds: readonly string[];
}

function getTabId(): string {
  let tabId = sessionStorage.getItem(TAB_ID_KEY);

  if (!tabId) {
    tabId = crypto.randomUUID();
    sessionStorage.setItem(TAB_ID_KEY, tabId);
  }

  return tabId;
}

/** Synchronously records the active execution when pagehide confirms navigation. */
export function recordPageUnload(executionIds: readonly string[]): void {
  if (executionIds.length === 0) return;

  try {
    const key = `${MARKER_PREFIX}${getTabId()}`;
    const existing = localStorage.getItem(key);
    let existingIds: readonly string[] = [];

    if (existing) {
      try {
        const parsed: unknown = JSON.parse(existing);

        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          'version' in parsed &&
          parsed.version === 1 &&
          'executionIds' in parsed &&
          Array.isArray(parsed.executionIds) &&
          parsed.executionIds.every((id) => typeof id === 'string')
        ) {
          existingIds = parsed.executionIds;
        }
      } catch {
        // Replace an invalid marker with the current known execution IDs.
      }
    }

    const marker: UnloadMarker = {
      version: 1,
      executionIds: [...new Set([...existingIds, ...executionIds])],
    };

    localStorage.setItem(key, JSON.stringify(marker));
  } catch {
    // If storage is unavailable, the existing worker-lease recovery remains the fallback.
  }
}

/**
 * Applies pagehide markers on the next load. Locked executions are retained in
 * their marker and retried by the workspace recovery monitor.
 */
export async function recoverPageUnloadMarkers(): Promise<{
  readonly recovered: number;
  readonly pending: number;
}> {
  let recovered = 0;
  let pending = 0;

  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    ).filter((key): key is string => key?.startsWith(MARKER_PREFIX) === true);

    for (const key of keys) {
      const raw = localStorage.getItem(key);

      if (!raw) {
        localStorage.removeItem(key);
        continue;
      }

      let marker: UnloadMarker;

      try {
        const parsed: unknown = JSON.parse(raw);

        if (
          typeof parsed !== 'object' ||
          parsed === null ||
          !('version' in parsed) ||
          parsed.version !== 1 ||
          !('executionIds' in parsed) ||
          !Array.isArray(parsed.executionIds) ||
          !parsed.executionIds.every((id) => typeof id === 'string')
        ) {
          localStorage.removeItem(key);
          continue;
        }

        marker = parsed as UnloadMarker;
      } catch {
        localStorage.removeItem(key);
        continue;
      }

      const result = await cancelExecutionsAfterPageUnload(marker.executionIds);

      recovered += result.cancelledIds.length;
      pending += result.pendingIds.length;

      if (result.pendingIds.length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(
          key,
          JSON.stringify({ version: 1, executionIds: result.pendingIds } satisfies UnloadMarker),
        );
      }
    }
  } catch {
    // Storage may be disabled; timestamp-based worker recovery remains available.
  }

  return { recovered, pending };
}
