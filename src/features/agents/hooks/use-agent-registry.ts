'use client';

import { useEffect, useState } from 'react';
import type { AgentVersion, EvaluationResult } from '@/domain/model';
import type { SimulationRecord } from '@/runtime/contracts';
import { listSimulationRecords } from '@/persistence/database';
import { listWorkspaceRecords } from '@/persistence/workspace';
import { WORKSPACE_DATA_CHANGED } from '@/persistence/workspace-events';
import { DEFAULT_AGENTS } from '../model/agent-registry';

export interface AgentVersionRecord extends AgentVersion {
  readonly promptVersion?: string;
  readonly instructionVersion?: string;
  readonly toolDefinitionVersion?: string;
}

export function useAgentRegistry() {
  const [agents, setAgents] = useState<
    readonly { id: string; name: string; description: string }[]
  >([]);
  const [versions, setVersions] = useState<readonly AgentVersionRecord[]>([]);
  const [records, setRecords] = useState<readonly SimulationRecord[]>([]);
  const [evaluations, setEvaluations] = useState<readonly EvaluationResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let request = 0;

    const refresh = async (): Promise<void> => {
      const currentRequest = ++request;
      const [agentRows, versionRows, executionRows, evaluationRows] = await Promise.all([
        listWorkspaceRecords<{ id: string; name: string; description: string }>('agents'),
        listWorkspaceRecords<AgentVersionRecord>('agentVersions'),
        listSimulationRecords(),
        listWorkspaceRecords<EvaluationResult>('evaluationResults'),
      ]);

      if (!active || currentRequest !== request) return;

      const availableAgents = agentRows.length ? agentRows : DEFAULT_AGENTS;

      setAgents(availableAgents);
      setVersions(versionRows);
      setRecords(executionRows);
      setEvaluations(evaluationRows);
      setError(null);
      setLoading(false);
    };

    const onWorkspaceChange = (event: Event): void => {
      const storeName = (event as CustomEvent<{ storeName?: string }>).detail?.storeName;

      if (storeName && !['agents', 'agentVersions', 'evaluationResults'].includes(storeName))
        return;

      void refresh().catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to refresh agents.');
      });
    };

    window.addEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    void refresh().catch((cause: unknown) => {
      if (active) {
        setError(cause instanceof Error ? cause.message : 'Unable to load agents.');
        setLoading(false);
      }
    });

    return () => {
      active = false;
      window.removeEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    };
  }, []);

  return { agents, versions, records, evaluations, loading, error };
}
