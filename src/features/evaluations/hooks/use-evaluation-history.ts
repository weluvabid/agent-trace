'use client';

import { useMemo, useState } from 'react';
import type { PaginationState, SortingState } from '@tanstack/react-table';
import type { EvaluationResult } from '@/domain/model';
import { evaluationSuiteKey, type EvaluationHistoryRow } from '@/features/evaluations/model';

export function useEvaluationHistory(results: readonly EvaluationResult[]) {
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatuses, setHistoryStatuses] = useState<string[]>([]);
  const [historySuites, setHistorySuites] = useState<string[]>([]);
  const [paginationState, setPaginationState] = useState<{
    readonly pagination: PaginationState;
    readonly resultCount: number;
  }>({
    pagination: { pageIndex: 0, pageSize: 10 },
    resultCount: results.length,
  });
  const historyPagination =
    paginationState.resultCount === results.length
      ? paginationState.pagination
      : { ...paginationState.pagination, pageIndex: 0 };
  const [historySorting, setHistorySorting] = useState<SortingState>([
    { id: 'evaluatedAt', desc: true },
  ]);

  const setHistoryPagination = (
    updater: PaginationState | ((current: PaginationState) => PaginationState),
  ): void => {
    setPaginationState((current) => {
      const currentPagination =
        current.resultCount === results.length
          ? current.pagination
          : { ...current.pagination, pageIndex: 0 };

      return {
        pagination: typeof updater === 'function' ? updater(currentPagination) : updater,
        resultCount: results.length,
      };
    });
  };

  const historySuiteOptions = useMemo(
    () => [...new Set(results.map(evaluationSuiteKey))].sort(),
    [results],
  );
  const filteredResults = useMemo(() => {
    const query = historySearch.trim().toLocaleLowerCase();

    return results.filter((result) => {
      const suiteKeyForResult = evaluationSuiteKey(result);
      const status = result.passed ? 'passed' : 'failed';
      const searchable = [
        result.executionId,
        result.suiteId,
        result.suiteSnapshot?.name ?? '',
        result.agentVersionId ?? '',
        result.evaluatorVersion ?? '',
      ]
        .join(' ')
        .toLocaleLowerCase();

      return (
        (!query || searchable.includes(query)) &&
        (historyStatuses.length === 0 || historyStatuses.includes(status)) &&
        (historySuites.length === 0 || historySuites.includes(suiteKeyForResult))
      );
    });
  }, [historySearch, historyStatuses, historySuites, results]);
  const historyRows = useMemo<EvaluationHistoryRow[]>(
    () =>
      filteredResults.map((result) => ({
        id: result.id,
        result,
        status: result.passed ? 'passed' : 'failed',
        executionId: result.executionId,
        suite: result.suiteSnapshot?.name ?? result.suiteId,
        suiteVersion: result.suiteVersion,
        assertionScore: `${result.assertions.filter((item) => item.passed).length}/${result.assertions.length}`,
        agentVersion: result.agentVersionId ?? 'Unknown',
        evaluatedAt: Date.parse(result.evaluatedAt),
      })),
    [filteredResults],
  );

  return {
    historySearch,
    setHistorySearch,
    historyStatuses,
    setHistoryStatuses,
    historySuites,
    setHistorySuites,
    historyPagination,
    setHistoryPagination,
    historySorting,
    setHistorySorting,
    historySuiteOptions,
    historyRows,
  };
}
