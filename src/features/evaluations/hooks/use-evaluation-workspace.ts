import { useCallback, useEffect, useState } from 'react';
import type { EvaluationResult, EvaluationSuite } from '@/domain/model';
import { addWorkspaceRecord, listWorkspaceRecords } from '@/persistence/workspace';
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

    listWorkspaceRecords<EvaluationResult>('evaluationResults')
      .then((storedResults) => {
        if (!cancelled) {
          setResults((current) => mergeEvaluationResults(storedResults, current));
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setResultsError(
            cause instanceof Error ? cause.message : 'Unable to load the local workspace.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const saveResult = useCallback(async (result: EvaluationResult): Promise<void> => {
    await addWorkspaceRecord('evaluationResults', result);
    setResults((current) => [result, ...current]);
  }, []);

  return { suites, results, error: suiteError ?? resultsError, saveSuite, saveResult };
}
