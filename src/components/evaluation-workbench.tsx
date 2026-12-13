'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ShieldCheck } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { ExecutionViewModel } from '@/runtime/contracts';
import { useExecutionRecords } from '@/hooks/use-execution-records';
import { evaluateExecution, MAX_EVALUATION_ASSERTIONS } from '@/evaluation/evaluate';
import { initialEvaluationSuites } from '@/evaluation/suites';
import type { Assertion, EvaluationResult, EvaluationSuite } from '@/domain/model';
import { EvaluationDialog } from '@/features/evaluations/components/evaluation-dialog';
import { EvaluationHistory } from '@/features/evaluations/components/evaluation-history';
import { SuiteEditorDialog } from '@/features/evaluations/components/suite-editor-dialog';
import { useEvaluationWorkspace } from '@/features/evaluations/hooks/use-evaluation-workspace';
import {
  createAssertion,
  getExecutionDuration,
  TERMINAL_EXECUTION_STATUSES,
} from '@/features/evaluations/model';

export function EvaluationWorkbench({ dialogsOnly = false }: { readonly dialogsOnly?: boolean }) {
  const {
    suites,
    results,
    error: workspaceLoadError,
    saveSuite: persistSuite,
    saveResult: persistResult,
  } = useEvaluationWorkspace();
  const [suiteKey, setSuiteKey] = useState(
    `${initialEvaluationSuites[0].id}:v${initialEvaluationSuites[0].version}`,
  );
  const { records, error: executionLoadError, hydrated } = useExecutionRecords();
  const eligibleRecords = records.filter(
    (record) =>
      TERMINAL_EXECUTION_STATUSES.has(record.execution.status) &&
      Boolean(record.execution.completedAt),
  );
  const [selectedExecutionId, setSelectedExecutionId] = useState('');
  const [creating, setCreating] = useState(false);
  const [creatingVersion, setCreatingVersion] = useState(false);
  const [evaluationOpen, setEvaluationOpen] = useState(false);
  const [evaluationMode, setEvaluationMode] = useState<'new' | 'inspect'>('new');
  const [assertionsOpen, setAssertionsOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftAssertions, setDraftAssertions] = useState<readonly Assertion[]>([]);
  const [activeResultId, setActiveResultId] = useState<string>();
  const [localPersistenceError, setLocalPersistenceError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const executionId = eligibleRecords.some((record) => record.execution.id === selectedExecutionId)
    ? selectedExecutionId
    : (eligibleRecords[0]?.execution.id ?? '');
  const persistenceError = executionLoadError ?? workspaceLoadError ?? localPersistenceError;
  const suite = suites.find((item) => `${item.id}:v${item.version}` === suiteKey) ?? suites[0];
  const storedRecord = records.find((item) => item.execution.id === executionId);
  const scenario: ExecutionViewModel = storedRecord
    ? {
        id: storedRecord.execution.id,
        title: 'Generated local execution',
        description: `Seed ${storedRecord.seed} · ${storedRecord.algorithmVersion}`,
        execution: storedRecord.execution,
        events: storedRecord.events,
      }
    : {
        id: 'no-execution',
        title: 'No persisted execution selected',
        description: 'Run a simulation from the execution explorer first.',
        execution: {
          id: '',
          agentVersionId: '',
          status: 'queued',
          startedAt: new Date(0).toISOString(),
          isSimulated: true,
        },
        events: [],
      };
  const duration = storedRecord ? getExecutionDuration(scenario) : undefined;
  const activeResult = results.find((result) => result.id === activeResultId);
  const passCount = results.filter((result) => result.passed).length;

  useEffect(() => {
    if (persistenceError) toast.error(persistenceError);
  }, [persistenceError]);

  useEffect(() => {
    if (!dialogsOnly) return;

    const handleCreate = (event: Event): void => {
      const action = (event as CustomEvent<string>).detail;

      if (action === 'suite') {
        setDraftName('New evaluation suite');
        setDraftAssertions([createAssertion('required_event')]);
        setCreatingVersion(false);
        setCreating(true);
      } else if (action === 'evaluation') {
        setActiveResultId(undefined);
        setEvaluationMode('new');
        setAssertionsOpen(false);
        setEvaluationOpen(true);
      }
    };

    window.addEventListener('agenttrace:create', handleCreate);

    return () => window.removeEventListener('agenttrace:create', handleCreate);
  }, [dialogsOnly]);

  async function saveSuite(): Promise<void> {
    const name = draftName.trim();

    if (
      !name ||
      draftAssertions.length === 0 ||
      draftAssertions.length > MAX_EVALUATION_ASSERTIONS
    ) {
      return;
    }

    const nextSuite: EvaluationSuite = {
      id: creatingVersion ? suite.id : `suite_${crypto.randomUUID()}`,
      version: creatingVersion
        ? Math.max(
            0,
            ...suites.filter((item) => item.id === suite.id).map((item) => item.version),
          ) + 1
        : 1,
      name,
      assertions: draftAssertions.map((item) => ({ ...item })),
    };

    setLocalPersistenceError(null);

    try {
      await persistSuite(nextSuite);
    } catch (cause) {
      setLocalPersistenceError(
        cause instanceof Error ? cause.message : 'Unable to save evaluation suite.',
      );

      return;
    }

    setSuiteKey(`${nextSuite.id}:v${nextSuite.version}`);
    setCreating(false);
    setCreatingVersion(false);
    setDraftName('');
    setDraftAssertions([]);
    setActiveResultId(undefined);
    toast.success(
      creatingVersion ? 'Evaluation suite version created.' : 'Evaluation suite created.',
    );
  }

  async function runEvaluation(): Promise<void> {
    if (duration === undefined) {
      return;
    }

    if (!storedRecord) return;

    const result = evaluateExecution(
      scenario.execution.id,
      suite,
      scenario.events,
      duration,
      undefined,
      {
        executionStatus: scenario.execution.status,
        agentVersionId: scenario.execution.agentVersionId,
        executionStartedAt: scenario.execution.startedAt,
        executionCompletedAt: scenario.execution.completedAt,
        configHash: storedRecord.configHash,
        algorithmVersion: storedRecord.algorithmVersion,
        provider: scenario.execution.provider,
        model: scenario.execution.model,
        promptVersion: scenario.execution.promptVersion,
        toolDefinitionVersion: scenario.execution.toolDefinitionVersion,
        providerConfigHash: scenario.execution.providerConfigHash,
      },
    );

    setLocalPersistenceError(null);

    try {
      await persistResult(result);
    } catch (cause) {
      setLocalPersistenceError(
        cause instanceof Error ? cause.message : 'Unable to persist evaluation result.',
      );

      return;
    }

    setActiveResultId(result.id);
    toast.success('Evaluation completed and saved.');
  }

  const inspectResult = useCallback(
    (result: EvaluationResult): void => {
      setSuiteKey(`${result.suiteId}:v${result.suiteVersion}`);
      setSelectedExecutionId(result.executionId);
      setActiveResultId(result.id);
      setEvaluationMode('inspect');
      setAssertionsOpen(false);
      setEvaluationOpen(true);
    },
    [
      setSuiteKey,
      setSelectedExecutionId,
      setActiveResultId,
      setEvaluationMode,
      setAssertionsOpen,
      setEvaluationOpen,
    ],
  );

  return (
    <div
      className={
        dialogsOnly
          ? 'hidden'
          : 'mx-auto w-full min-w-0 max-w-screen-2xl space-y-6 p-4 sm:p-6 lg:p-8'
      }
    >
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs text-muted-foreground">QUALITY / EVALUATION</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Evaluation workbench</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Run deterministic, versioned assertions against recorded agent executions.
          </p>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Suite versions</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{suites.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Immutable snapshots</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Assertions</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {suites.reduce((total, item) => total + item.assertions.length, 0)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Across suite versions</p>
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">Overall pass rate</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {results.length ? `${Math.round((passCount / results.length) * 100)}%` : '—'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {results.length} persisted evaluations
            </p>
          </CardContent>
        </Card>
      </section>

      <SuiteEditorDialog
        open={creating}
        onOpenChange={(open) => {
          setCreating(open);

          if (!open) {
            setCreatingVersion(false);
            setSaving(false);
          }
        }}
        isNewVersion={creatingVersion}
        suite={suite}
        name={draftName}
        onNameChange={setDraftName}
        assertions={draftAssertions}
        onAssertionChange={(index, next) =>
          setDraftAssertions((current) =>
            current.map((item, itemIndex) => (itemIndex === index ? next : item)),
          )
        }
        onAssertionRemove={(index) =>
          setDraftAssertions((current) => current.filter((_, itemIndex) => itemIndex !== index))
        }
        onAddAssertion={() =>
          setDraftAssertions((current) =>
            current.length >= MAX_EVALUATION_ASSERTIONS
              ? current
              : [...current, createAssertion('required_event')],
          )
        }
        saving={saving}
        onSubmit={() => {
          setSaving(true);
          saveSuite()
            .catch((cause: unknown) => {
              setLocalPersistenceError(
                cause instanceof Error ? cause.message : 'Unable to save evaluation suite.',
              );
            })
            .finally(() => setSaving(false));
        }}
        onCancel={() => setCreating(false)}
      />

      <EvaluationDialog
        open={evaluationOpen}
        onOpenChange={(open) => {
          setEvaluationOpen(open);

          if (!open) {
            setEvaluationMode('new');
            setAssertionsOpen(false);
          }
        }}
        mode={evaluationMode}
        suites={suites}
        suite={suite}
        records={evaluationMode === 'inspect' ? records : eligibleRecords}
        executionId={
          evaluationMode === 'inspect' ? (activeResult?.executionId ?? executionId) : executionId
        }
        scenario={scenario}
        duration={duration}
        storedRecord={storedRecord}
        activeResult={activeResult}
        assertionsOpen={assertionsOpen}
        onSuiteChange={(value) => {
          const latestVersion = Math.max(
            ...suites.filter((item) => item.id === value).map((item) => item.version),
          );

          setSuiteKey(`${value}:v${latestVersion}`);
          setActiveResultId(undefined);
        }}
        onVersionChange={(value) => {
          setSuiteKey(`${suite.id}:v${value}`);
          setActiveResultId(undefined);
        }}
        onExecutionChange={(value) => {
          setSelectedExecutionId(value);
          setActiveResultId(undefined);
        }}
        onAssertionsOpenChange={setAssertionsOpen}
        onCreateVersion={() => {
          setDraftName(suite.name);
          setDraftAssertions(suite.assertions.map((item) => ({ ...item })));
          setCreatingVersion(true);
          setCreating(true);
        }}
        onClose={() => setEvaluationOpen(false)}
        onRunEvaluation={() => {
          runEvaluation().catch((cause: unknown) =>
            setLocalPersistenceError(
              cause instanceof Error ? cause.message : 'Unable to persist evaluation result.',
            ),
          );
        }}
      />

      {!dialogsOnly && hydrated && eligibleRecords.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-sm font-semibold">No eligible executions yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Run and complete a simulation in the execution explorer before starting an evaluation.
            </p>
            <Button asChild className="mt-4" variant="outline">
              <Link href="/">Open execution explorer</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <EvaluationHistory results={results} onInspect={inspectResult} />
      <p className="text-center text-xs text-muted-foreground">
        <ShieldCheck className="mr-1 inline size-3.5" /> Evaluations use recorded trace evidence
        only. No provider calls or model-generated judgements.
      </p>
    </div>
  );
}
