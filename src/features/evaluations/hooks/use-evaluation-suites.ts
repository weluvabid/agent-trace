import { useCallback, useEffect, useState } from 'react';
import type { EvaluationSuite } from '@/domain/model';
import { addWorkspaceRecord, listWorkspaceRecords } from '@/persistence/workspace';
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

    listWorkspaceRecords<StoredEvaluationSuite>('evaluationSuites')
      .then((storedSuites) => {
        if (!cancelled) {
          setSuites((current) => mergeEvaluationSuites(storedSuites, current));
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Unable to load evaluation suites.');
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

  return { suites, error, saveSuite };
}
