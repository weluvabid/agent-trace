'use client';

import { useEffect } from 'react';
import { recoverStaleExecutions } from '@/persistence/database';
import { recoverPageUnloadMarkers } from '@/persistence/unload-recovery';
import { WORKSPACE_CHANNEL } from '@/config/channels';

export function WorkspaceRecoveryMonitor() {
  useEffect(() => {
    let stopped = false;
    let running = false;
    const channel = new BroadcastChannel(WORKSPACE_CHANNEL);

    const check = async (): Promise<void> => {
      if (stopped || running || document.visibilityState === 'hidden') return;

      running = true;

      try {
        const unloadResult = await recoverPageUnloadMarkers();
        // Do not let the generic stale-lease path mark an explicitly unloaded job
        // as failed while its unload marker is waiting for the previous worker lock.
        const staleRecovered = unloadResult.pending === 0 ? await recoverStaleExecutions() : 0;
        const recovered = unloadResult.recovered + staleRecovered;

        if (recovered > 0) {
          channel.postMessage({ type: 'workspace-recovery', recovered });
        }
      } catch {
        // Recovery is best-effort here; the next low-priority pass retries it.
      } finally {
        running = false;
      }
    };

    const interval = window.setInterval(() => {
      check().catch(() => undefined);
    }, 15_000);
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') check().catch(() => undefined);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    check().catch(() => undefined);

    return () => {
      stopped = true;
      channel.close();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return null;
}
