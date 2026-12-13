import { useMemo, useState } from 'react';
import { useEvaluationSuites } from '@/features/evaluations/hooks/use-evaluation-suites';
import { useExecutionRecords } from '@/hooks/use-execution-records';
import { buildVersionComparison } from '@/features/comparisons/model';

const ELIGIBLE_STATUSES = new Set(['completed', 'failed', 'cancelled']);

export function useVersionComparison() {
  const { suites, error: suiteLoadError } = useEvaluationSuites();
  const { records, error: executionLoadError, hydrated } = useExecutionRecords();
  const [suiteKey, setSuiteKey] = useState('');
  const [selectedBaselineId, setSelectedBaselineId] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState('');

  const suite = suites.find((item) => `${item.id}:v${item.version}` === suiteKey) ?? suites[0];
  const eligibleRecords = useMemo(
    () =>
      records.filter(
        (item) =>
          ELIGIBLE_STATUSES.has(item.execution.status) && Boolean(item.execution.completedAt),
      ),
    [records],
  );

  const baselineId = eligibleRecords.some((record) => record.execution.id === selectedBaselineId)
    ? selectedBaselineId
    : (eligibleRecords[0]?.execution.id ?? '');
  const candidateId = eligibleRecords.some(
    (record) => record.execution.id === selectedCandidateId && record.execution.id !== baselineId,
  )
    ? selectedCandidateId
    : (eligibleRecords.find((record) => record.execution.id !== baselineId)?.execution.id ?? '');

  const baselineRecord = records.find((item) => item.execution.id === baselineId);
  const candidateRecord = records.find((item) => item.execution.id === candidateId);
  const comparison = useMemo(
    () =>
      suite && baselineRecord && candidateRecord
        ? buildVersionComparison(suite, baselineRecord, candidateRecord)
        : undefined,
    [suite, baselineRecord, candidateRecord],
  );

  return {
    suites,
    suite,
    suiteKey,
    setSuiteKey,
    eligibleRecords,
    baselineId,
    candidateId,
    baselineRecord,
    candidateRecord,
    setSelectedBaselineId,
    setSelectedCandidateId,
    comparison,
    hydrated,
    loadError: executionLoadError ?? suiteLoadError,
  };
}
