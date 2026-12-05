import { useCallback, useEffect, useState } from 'react';
import type { EvaluationResult, EvaluationSuite } from '@/domain/model';
import { addWorkspaceRecord, listWorkspaceRecords } from '@/persistence/workspace';
import { initialEvaluationSuites } from '@/evaluation/suites';

interface StoredEvaluationSuite {
  readonly id: string;
  readonly suite: EvaluationSuite;
}

interface EvaluationWorkspace {
  readonly suites: readonly EvaluationSuite[];
  readonly results: readonly EvaluationResult[];
  readonly error: string | null;
  readonly saveSuite: (suite: EvaluationSuite) => Promise<void>;
  readonly saveResult: (result: EvaluationResult) => Promise<void>;
}

export function useEvaluationWorkspace(): EvaluationWorkspace {
  const [suites, setSuites] = useState<readonly EvaluationSuite[]>(initialEvaluationSuites);
  const [results, setResults] = useState<readonly EvaluationResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      listWorkspaceRecords<StoredEvaluationSuite>('evaluationSuites'),
      listWorkspaceRecords<EvaluationResult>('evaluationResults'),
    ])
      .then(([storedSuites, storedResults]) => {
        if (cancelled) return;

        if (storedSuites.length > 0) {
          const suiteMap = new Map(
            [...initialEvaluationSuites, ...storedSuites.map((item) => item.suite)].map(
              (suite) => [`${suite.id}:v${suite.version}`, suite],
            ),
          );

          setSuites([...suiteMap.values()]);
        }

        setResults(
          [...storedResults].sort(
            (left, right) => Date.parse(right.evaluatedAt) - Date.parse(left.evaluatedAt),
          ),
        );
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(
            cause instanceof Error ? cause.message : 'Unable to load the local workspace.',
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const saveSuite = useCallback(async (suite: EvaluationSuite): Promise<void> => {
    await addWorkspaceRecord('evaluationSuites', {
      id: `${suite.id}:v${suite.version}`,
      suite,
    });
    setSuites((current) => [...current, suite]);
  }, []);

  const saveResult = useCallback(async (result: EvaluationResult): Promise<void> => {
    await addWorkspaceRecord('evaluationResults', result);
    setResults((current) => [result, ...current]);
  }, []);

  return { suites, results, error, saveSuite, saveResult };
}
