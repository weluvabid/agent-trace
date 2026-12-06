import { useCallback, useEffect, useState } from 'react';
import type { EvaluationSuite } from '@/domain/model';
import { addWorkspaceRecord, listWorkspaceRecords } from '@/persistence/workspace';
import {
  WORKSPACE_DATA_CHANGED,
  publishWorkspaceDataChanged,
} from '@/persistence/workspace-events';
import { initialEvaluationSuites } from '@/evaluation/suites';

interface StoredEvaluationSuite {
  readonly id: string;
  readonly suite: EvaluationSuite;
}

interface EvaluationSuites {
  readonly suites: readonly EvaluationSuite[];
  readonly error: string | null;
  readonly saveSuite: (suite: EvaluationSuite) => Promise<void>;
}

function mergeEvaluationSuites(
  storedSuites: readonly StoredEvaluationSuite[],
  currentSuites: readonly EvaluationSuite[] = initialEvaluationSuites,
): EvaluationSuite[] {
  const suites = new Map<string, EvaluationSuite>();

  for (const suite of [...currentSuites, ...storedSuites.map((item) => item.suite)]) {
    suites.set(`${suite.id}:v${suite.version}`, suite);
  }

  return [...suites.values()];
}

export function useEvaluationSuites(): EvaluationSuites {
  const [suites, setSuites] = useState<readonly EvaluationSuite[]>(initialEvaluationSuites);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let request = 0;

    const refresh = async (): Promise<void> => {
      const currentRequest = ++request;
      const storedSuites = await listWorkspaceRecords<StoredEvaluationSuite>('evaluationSuites');

      if (!cancelled && currentRequest === request) {
        setSuites((current) => mergeEvaluationSuites(storedSuites, current));
      }
    };
    const onWorkspaceChange = (event: Event): void => {
      const storeName = (event as CustomEvent<{ storeName?: string }>).detail?.storeName;

      if (storeName === 'evaluationSuites') void refresh().catch(() => undefined);
    };

    window.addEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    void refresh().catch((cause: unknown) => {
      if (!cancelled)
        setError(cause instanceof Error ? cause.message : 'Unable to load evaluation suites.');
    });

    return () => {
      cancelled = true;
      window.removeEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    };
  }, []);

  const saveSuite = useCallback(async (suite: EvaluationSuite): Promise<void> => {
    await addWorkspaceRecord('evaluationSuites', {
      id: `${suite.id}:v${suite.version}`,
      suite,
    });
    setSuites((current) => [...current, suite]);
    publishWorkspaceDataChanged('evaluationSuites');
  }, []);

  return { suites, error, saveSuite };
}
