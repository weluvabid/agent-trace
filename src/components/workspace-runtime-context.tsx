'use client';

import { createContext, useContext } from 'react';
import type { useSimulationRuntime } from '@/hooks/use-simulation-runtime';
import type { ExecutionProvider } from '@/domain/model';

export interface WorkspaceRuntimeValue extends ReturnType<typeof useSimulationRuntime> {
  readonly provider: ExecutionProvider;
  readonly openTask: (provider: ExecutionProvider) => void;
}

export const WorkspaceRuntimeContext = createContext<WorkspaceRuntimeValue | null>(null);

export function useWorkspaceRuntime(): WorkspaceRuntimeValue {
  const value = useContext(WorkspaceRuntimeContext);

  if (!value) {
    throw new Error('useWorkspaceRuntime must be used inside WorkspaceRuntimeProvider.');
  }

  return value;
}
