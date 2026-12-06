import { useCallback, useEffect, useState } from 'react';
import type { EvaluationResult, EvaluationSuite } from '@/domain/model';
import { addWorkspaceRecord, listWorkspaceRecords } from '@/persistence/workspace';
import {
  WORKSPACE_DATA_CHANGED,
  publishWorkspaceDataChanged,
} from '@/persistence/workspace-events';
import { useEvaluationSuites } from './use-evaluation-suites';

function mergeEvaluationResults(
  storedResults: readonly EvaluationResult[],
  currentResults: readonly EvaluationResult[],
): EvaluationResult[] {
  const results = new Map<string, EvaluationResult>();

  for (const result of storedResults) {
    results.set(result.id, result);
  }

  for (const result of currentResults) {
    results.set(result.id, result);
  }

  return [...results.values()].sort(
    (left, right) => Date.parse(right.evaluatedAt) - Date.parse(left.evaluatedAt),
  );
}

interface EvaluationWorkspace {
  readonly suites: readonly EvaluationSuite[];
  readonly results: readonly EvaluationResult[];
  readonly error: string | null;
  readonly saveSuite: (suite: EvaluationSuite) => Promise<void>;
  readonly saveResult: (result: EvaluationResult) => Promise<void>;
}

export function useEvaluationWorkspace(): EvaluationWorkspace {
  const { suites, error: suiteError, saveSuite } = useEvaluationSuites();
  const [results, setResults] = useState<readonly EvaluationResult[]>([]);
  const [resultsError, setResultsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let request = 0;

    const refresh = async (): Promise<void> => {
      const currentRequest = ++request;
      const storedResults = await listWorkspaceRecords<EvaluationResult>('evaluationResults');

      if (!cancelled && currentRequest === request) {
        setResults((current) => mergeEvaluationResults(storedResults, current));
      }
    };
    const onWorkspaceChange = (event: Event): void => {
      const storeName = (event as CustomEvent<{ storeName?: string }>).detail?.storeName;

      if (storeName === 'evaluationResults') void refresh().catch(() => undefined);
    };

    window.addEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    void refresh().catch((cause: unknown) => {
      if (!cancelled)
        setResultsError(
          cause instanceof Error ? cause.message : 'Unable to load the local workspace.',
        );
    });

    return () => {
      cancelled = true;
      window.removeEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceChange);
    };
  }, []);

  const saveResult = useCallback(async (result: EvaluationResult): Promise<void> => {
    await addWorkspaceRecord('evaluationResults', result);
    setResults((current) => [result, ...current]);
    publishWorkspaceDataChanged('evaluationResults');
  }, []);

  return { suites, results, error: suiteError ?? resultsError, saveSuite, saveResult };
}
