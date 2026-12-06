'use client';

import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExecutionProvider } from '@/domain/model';
import { useSimulationRuntime } from '@/hooks/use-simulation-runtime';
import { useExecutionNotifications } from '@/hooks/use-execution-notifications';
import { WorkspaceTaskDialog } from '@/components/workspace-task-dialog';
import {
  WorkspaceRuntimeContext,
  type WorkspaceRuntimeValue,
} from '@/components/workspace-runtime-context';

export function WorkspaceRuntimeProvider({ children }: { readonly children: ReactNode }) {
  const runtime = useSimulationRuntime();
  const [provider, setProvider] = useState<ExecutionProvider>('local_simulation');
  const openTask = useCallback((nextProvider: ExecutionProvider) => setProvider(nextProvider), []);
  const value = useMemo<WorkspaceRuntimeValue>(
    () => ({ ...runtime, provider, openTask }),
    [runtime, provider, openTask],
  );

  useExecutionNotifications(runtime);

  return (
    <WorkspaceRuntimeContext.Provider value={value}>
      {children}
      <WorkspaceTaskDialog />
    </WorkspaceRuntimeContext.Provider>
  );
}

export { useWorkspaceRuntime } from '@/components/workspace-runtime-context';
