'use client';

import { useCallback, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  ChevronDown,
  Plus,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import {
  formatAssertionType,
  formatExecutionStatus,
  formatToolName,
  parseToolEvidence,
  TOOL_PRESENTATION,
} from '@/lib/observability-labels';
import type { ExecutionViewModel } from '@/runtime/contracts';
import { useExecutionRecords } from '@/hooks/use-execution-records';
import { evaluateExecution, MAX_EVALUATION_ASSERTIONS } from '@/evaluation/evaluate';
import { initialEvaluationSuites } from '@/evaluation/suites';
import type { Assertion, EvaluationResult, EvaluationSuite } from '@/domain/model';
import { AssertionEditor } from '@/features/evaluations/components/assertion-editor';
import { EvaluationHistory } from '@/features/evaluations/components/evaluation-history';
import { useEvaluationWorkspace } from '@/features/evaluations/hooks/use-evaluation-workspace';
import {
  assertionValue,
  createAssertion,
  formatEvaluationTimestamp,
  getExecutionDuration,
  isAssertionValid,
  TERMINAL_EXECUTION_STATUSES,
} from '@/features/evaluations/model';

export function EvaluationWorkbench() {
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
  const { records, error: executionLoadError } = useExecutionRecords();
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
  const executionId = records.some((record) => record.execution.id === selectedExecutionId)
    ? selectedExecutionId
    : ((
        records.find((record) => TERMINAL_EXECUTION_STATUSES.has(record.execution.status)) ??
        records[0]
      )?.execution.id ?? '');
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
      version: creatingVersion ? suite.version + 1 : 1,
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
  }

  const inspectResult = useCallback((result: EvaluationResult): void => {
    setSuiteKey(`${result.suiteId}:v${result.suiteVersion}`);
    setSelectedExecutionId(result.executionId);
    setActiveResultId(result.id);
    setEvaluationMode('inspect');
    setAssertionsOpen(false);
    setEvaluationOpen(true);
  }, []);

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      {persistenceError ? (
        <p role="alert" className="text-sm text-destructive">
          {persistenceError}
        </p>
      ) : null}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs text-muted-foreground">QUALITY / EVALUATION</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Evaluation workbench</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Run deterministic, versioned assertions against recorded agent executions.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 self-start sm:w-auto sm:flex-row">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => {
              setDraftName('New evaluation suite');
              setDraftAssertions([createAssertion('required_event')]);
              setCreatingVersion(false);
              setCreating(true);
            }}
          >
            <Plus className="mr-2 size-4" /> New suite
          </Button>
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={() => {
              setActiveResultId(undefined);
              setEvaluationMode('new');
              setAssertionsOpen(false);
              setEvaluationOpen(true);
            }}
          >
            <ClipboardCheck className="mr-2 size-4" /> New evaluation
          </Button>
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

      <Dialog
        open={creating}
        onOpenChange={(open) => {
          setCreating(open);

          if (!open) {
            setCreatingVersion(false);
            setSaving(false);
          }
        }}
      >
        <DialogContent className="flex max-h-[90dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 py-5 text-left sm:px-7">
            <DialogTitle>
              {creatingVersion
                ? `Create ${suite.name} v${suite.version + 1}`
                : 'Create evaluation suite'}
            </DialogTitle>
            <DialogDescription>
              Define deterministic checks for recorded agent behaviour. Saving creates an immutable
              suite version.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              setSaving(true);
              saveSuite()
                .catch((cause: unknown) => {
                  setLocalPersistenceError(
                    cause instanceof Error ? cause.message : 'Unable to save evaluation suite.',
                  );
                })
                .finally(() => setSaving(false));
            }}
          >
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5 sm:px-7">
              <FieldSet>
                <FieldLegend>Suite details</FieldLegend>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="evaluation-suite-name">Suite name</FieldLabel>
                    <Input
                      id="evaluation-suite-name"
                      value={draftName}
                      maxLength={80}
                      onChange={(event) => setDraftName(event.target.value)}
                      placeholder="e.g. Research quality baseline"
                      required
                    />
                    <FieldDescription>
                      {creatingVersion
                        ? 'This creates a new immutable version; previous versions remain unchanged.'
                        : 'Give this collection of behavioural checks a clear, reusable name.'}
                    </FieldDescription>
                  </Field>
                </FieldGroup>
              </FieldSet>
              <FieldSet>
                <FieldLegend>
                  Assertions ({draftAssertions.length}/{MAX_EVALUATION_ASSERTIONS})
                </FieldLegend>
                <FieldDescription>
                  Each assertion is evaluated against the selected execution trace.
                </FieldDescription>
                <FieldGroup className="max-h-none gap-3 overflow-y-visible pr-1 lg:max-h-[360px] lg:overflow-y-auto">
                  {draftAssertions.map((assertion, index) => (
                    <AssertionEditor
                      key={index}
                      assertion={assertion}
                      onChange={(next) =>
                        setDraftAssertions((current) =>
                          current.map((item, itemIndex) => (itemIndex === index ? next : item)),
                        )
                      }
                      onRemove={() =>
                        setDraftAssertions((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                    />
                  ))}
                  <div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={draftAssertions.length >= MAX_EVALUATION_ASSERTIONS}
                      onClick={() =>
                        setDraftAssertions((current) =>
                          current.length >= MAX_EVALUATION_ASSERTIONS
                            ? current
                            : [...current, createAssertion('required_event')],
                        )
                      }
                    >
                      <Plus className="mr-1 size-3.5" /> Add assertion
                    </Button>
                  </div>
                </FieldGroup>
              </FieldSet>
            </div>
            <DialogFooter className="shrink-0 border-t px-6 py-4 sm:px-7">
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  saving ||
                  !draftName.trim() ||
                  draftAssertions.length === 0 ||
                  draftAssertions.length > MAX_EVALUATION_ASSERTIONS ||
                  !draftAssertions.every(isAssertionValid)
                }
              >
                <Save className="mr-2 size-4" />
                {saving ? 'Saving…' : creatingVersion ? 'Save new version' : 'Save suite'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={evaluationOpen}
        onOpenChange={(open) => {
          setEvaluationOpen(open);

          if (!open) {
            setEvaluationMode('new');
            setAssertionsOpen(false);
          }
        }}
      >
        <DialogContent className="flex h-[min(92dvh,900px)] w-[calc(100%-1rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100%-3rem)]">
          <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 text-left sm:px-6">
            <DialogTitle>
              {evaluationMode === 'inspect' ? 'Evaluation details' : 'Run evaluation'}
            </DialogTitle>
            <DialogDescription>
              {evaluationMode === 'inspect'
                ? 'Inspect the immutable result, execution provenance and assertion evidence.'
                : 'Choose a versioned suite and a persisted execution to evaluate.'}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Evaluation configuration</h3>
                {evaluationMode === 'inspect' && activeResult ? (
                  <Badge variant={activeResult.passed ? 'default' : 'destructive'}>
                    {activeResult.passed ? 'PASSED' : 'FAILED'}
                  </Badge>
                ) : null}
              </div>

              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <Field className="min-w-0">
                  <FieldLabel htmlFor="evaluation-suite">Suite</FieldLabel>
                  <Select
                    value={suiteKey}
                    disabled={evaluationMode === 'inspect'}
                    onValueChange={(value) => {
                      setSuiteKey(value);
                      setActiveResultId(undefined);
                    }}
                  >
                    <SelectTrigger id="evaluation-suite" className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {suites.map((item) => (
                        <SelectItem
                          key={`${item.id}:v${item.version}`}
                          value={`${item.id}:v${item.version}`}
                        >
                          {item.name} · v{item.version}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field className="min-w-0">
                  <FieldLabel htmlFor="evaluation-execution">Execution</FieldLabel>
                  <Select
                    value={
                      evaluationMode === 'inspect'
                        ? (activeResult?.executionId ?? executionId)
                        : executionId
                    }
                    disabled={evaluationMode === 'inspect'}
                    onValueChange={(value) => {
                      setSelectedExecutionId(value);
                      setActiveResultId(undefined);
                    }}
                  >
                    <SelectTrigger id="evaluation-execution" className="w-full min-w-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {records.map((item) => (
                        <SelectItem key={item.execution.id} value={item.execution.id}>
                          {item.execution.id} · {formatExecutionStatus(item.execution.status)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <div className="rounded-lg border bg-muted/20 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {evaluationMode === 'inspect' ? 'Recorded execution' : scenario.title}
                  </span>
                  <Badge variant="outline">
                    {formatExecutionStatus(
                      evaluationMode === 'inspect'
                        ? (activeResult?.executionStatus ?? scenario.execution.status)
                        : scenario.execution.status,
                    )}
                  </Badge>
                </div>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  {evaluationMode === 'inspect' ? activeResult?.executionId : scenario.execution.id}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {evaluationMode === 'inspect'
                    ? `${activeResult?.traceSnapshot?.length ?? 0} events · ${activeResult?.durationMs === undefined ? 'Duration unavailable' : `${activeResult.durationMs.toLocaleString()} ms`}`
                    : `${scenario.events.length} events · ${scenario.events.filter((event) => event.type === 'tool_call').length} tool calls · ${duration === undefined ? 'Duration unavailable' : `${duration.toLocaleString()} ms`}`}
                </p>
              </div>

              <Collapsible
                open={assertionsOpen}
                onOpenChange={setAssertionsOpen}
                className="rounded-lg border"
              >
                <div className="flex items-center justify-between gap-3 p-3 sm:p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      Assertions in v{activeResult?.suiteVersion ?? suite.version}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {activeResult?.suiteSnapshot?.assertions.length ?? suite.assertions.length}{' '}
                      deterministic checks
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {evaluationMode === 'new' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setDraftName(suite.name);
                          setDraftAssertions(suite.assertions.map((item) => ({ ...item })));
                          setCreatingVersion(true);
                          setEvaluationOpen(false);
                          setCreating(true);
                        }}
                      >
                        <Plus className="mr-1 size-3.5" /> New version
                      </Button>
                    ) : null}
                    <Badge variant="secondary">
                      {activeResult?.suiteSnapshot?.assertions.length ?? suite.assertions.length}
                    </Badge>
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Toggle assertions"
                      >
                        <ChevronDown className="size-4 transition-transform data-[state=open]:rotate-180" />
                      </Button>
                    </CollapsibleTrigger>
                  </div>
                </div>
                <CollapsibleContent className="border-t px-3 py-3 sm:px-4">
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {(activeResult?.suiteSnapshot?.assertions ?? suite.assertions).map(
                      (assertion, index) => (
                        <div
                          key={`${activeResult?.suiteId ?? suite.id}:${activeResult?.suiteVersion ?? suite.version}:${index}`}
                          className="flex min-w-0 items-start gap-2 rounded-md border px-3 py-2"
                        >
                          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 text-xs font-medium">
                            {formatAssertionType(assertion.type)}
                          </span>
                          <span className="ml-auto min-w-0 break-words text-right text-xs text-muted-foreground">
                            {assertionValue(assertion)}
                          </span>
                        </div>
                      ),
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </section>

            <Separator />

            <section className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Evaluation result</h3>
                  <p className="text-xs text-muted-foreground">
                    {activeResult
                      ? `${activeResult.suiteId} · v${activeResult.suiteVersion} · ${formatEvaluationTimestamp(activeResult.evaluatedAt)}`
                      : 'Run the selected suite to inspect assertion-level evidence.'}
                  </p>
                </div>
                {activeResult ? (
                  <Badge variant={activeResult.passed ? 'default' : 'destructive'}>
                    {activeResult.passed ? 'PASSED' : 'FAILED'}
                  </Badge>
                ) : (
                  <Badge variant="secondary">Not run</Badge>
                )}
              </div>

              {activeResult ? (
                <>
                  <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Passed</p>
                      <p className="mt-1 text-xl font-semibold tabular-nums">
                        {activeResult.assertions.filter((item) => item.passed).length}/
                        {activeResult.assertions.length}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">Execution</p>
                      <p className="mt-1 break-all font-mono text-xs">{activeResult.executionId}</p>
                    </div>
                  </div>

                  <div className="rounded-lg border p-3 text-xs">
                    <p className="font-medium">Evaluation provenance</p>
                    <dl className="mt-2 grid min-w-0 gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">Agent version</dt>
                        <dd className="mt-0.5 break-all font-mono">
                          {activeResult.agentVersionId ?? 'Legacy result'}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-muted-foreground">Evaluator</dt>
                        <dd className="mt-0.5 break-all font-mono">
                          {activeResult.evaluatorVersion ?? 'Legacy result'}
                        </dd>
                      </div>
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="text-muted-foreground">Trace fingerprint</dt>
                        <dd className="mt-0.5 break-all font-mono">
                          {activeResult.traceFingerprint ?? 'Not captured for this result'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="space-y-2">
                    {activeResult.assertions.map((item, index) => {
                      const expectedTools = parseToolEvidence(item.expected);
                      const observedTools = parseToolEvidence(item.actual);

                      return (
                        <div key={`${activeResult.id}:${index}`} className="rounded-lg border p-3">
                          <div className="flex min-w-0 items-center gap-2">
                            {item.passed ? (
                              <Check className="size-4 shrink-0 text-emerald-400" />
                            ) : (
                              <X className="size-4 shrink-0 text-red-400" />
                            )}
                            <span className="min-w-0 break-all font-mono text-xs">
                              {formatAssertionType(item.assertion.type)}
                            </span>
                            <Badge variant="outline" className="ml-auto shrink-0">
                              {item.passed ? 'Pass' : 'Fail'}
                            </Badge>
                          </div>
                          <div className="mt-2 grid min-w-0 gap-2 text-xs sm:grid-cols-2">
                            <div className="min-w-0">
                              <p className="text-muted-foreground">Expected</p>
                              {expectedTools.length > 0 ? (
                                <>
                                  <div className="mt-1 hidden flex-wrap gap-1.5 sm:flex">
                                    {expectedTools.map((tool) => (
                                      <Tooltip key={tool}>
                                        <TooltipTrigger asChild>
                                          <Badge variant="outline">{formatToolName(tool)}</Badge>
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-[min(90vw,28rem)]">
                                          <p>
                                            {
                                              TOOL_PRESENTATION[
                                                tool as keyof typeof TOOL_PRESENTATION
                                              ].description
                                            }
                                          </p>
                                          <p className="mt-1 font-mono text-[11px] opacity-75">
                                            {tool}
                                          </p>
                                        </TooltipContent>
                                      </Tooltip>
                                    ))}
                                  </div>
                                  <div className="mt-1 sm:hidden">
                                    <Popover>
                                      <PopoverTrigger asChild>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 text-xs"
                                        >
                                          {expectedTools.length} expected{' '}
                                          {expectedTools.length === 1 ? 'tool' : 'tools'}
                                        </Button>
                                      </PopoverTrigger>
                                      <PopoverContent
                                        align="start"
                                        className="max-w-[min(90vw,20rem)]"
                                      >
                                        <PopoverTitle>Expected tools</PopoverTitle>
                                        <div className="mt-2 space-y-2">
                                          {expectedTools.map((tool) => (
                                            <div key={tool} className="min-w-0">
                                              <p className="text-sm font-medium">
                                                {formatToolName(tool)}
                                              </p>
                                              <p className="text-xs text-muted-foreground">
                                                {
                                                  TOOL_PRESENTATION[
                                                    tool as keyof typeof TOOL_PRESENTATION
                                                  ].description
                                                }
                                              </p>
                                              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                                                {tool}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      </PopoverContent>
                                    </Popover>
                                  </div>
                                </>
                              ) : (
                                <p className="mt-0.5 break-words">{item.expected}</p>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-muted-foreground">Observed</p>
                              {observedTools.length > 0 ? (
                                <>
                                  <div className="mt-1 hidden flex-wrap gap-1.5 sm:flex">
                                    {observedTools.map((tool) => (
                                      <Tooltip key={tool}>
                                        <TooltipTrigger asChild>
                                          <Badge variant="outline">{formatToolName(tool)}</Badge>
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-[min(90vw,28rem)]">
                                          <p>
                                            {
                                              TOOL_PRESENTATION[
                                                tool as keyof typeof TOOL_PRESENTATION
                                              ].description
                                            }
                                          </p>
                                          <p className="mt-1 font-mono text-[11px] opacity-75">
                                            {tool}
                                          </p>
                                        </TooltipContent>
                                      </Tooltip>
                                    ))}
                                  </div>
                                  <div className="mt-1 sm:hidden">
                                    <Popover>
                                      <PopoverTrigger asChild>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 text-xs"
                                        >
                                          {observedTools.length} observed{' '}
                                          {observedTools.length === 1 ? 'tool' : 'tools'}
                                        </Button>
                                      </PopoverTrigger>
                                      <PopoverContent
                                        align="start"
                                        className="max-w-[min(90vw,20rem)]"
                                      >
                                        <PopoverTitle>Observed tools</PopoverTitle>
                                        <div className="mt-2 space-y-2">
                                          {observedTools.map((tool) => (
                                            <div key={tool} className="min-w-0">
                                              <p className="text-sm font-medium">
                                                {formatToolName(tool)}
                                              </p>
                                              <p className="text-xs text-muted-foreground">
                                                {
                                                  TOOL_PRESENTATION[
                                                    tool as keyof typeof TOOL_PRESENTATION
                                                  ].description
                                                }
                                              </p>
                                              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                                                {tool}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      </PopoverContent>
                                    </Popover>
                                  </div>
                                </>
                              ) : (
                                <p className="mt-0.5 break-words">{item.actual}</p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="flex min-h-40 flex-col items-center justify-center rounded-lg border border-dashed px-5 text-center">
                  <ClipboardCheck className="size-7 text-muted-foreground" />
                  <p className="mt-3 text-sm font-medium">No evaluation result yet</p>
                  <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                    Run the selected suite against a completed execution. The recorded result and
                    assertion evidence will appear here.
                  </p>
                </div>
              )}
            </section>
          </div>

          <DialogFooter className="shrink-0 border-t px-4 py-3 sm:px-6">
            <Button type="button" variant="outline" onClick={() => setEvaluationOpen(false)}>
              Close
            </Button>
            {evaluationMode === 'new' ? (
              <Button
                type="button"
                disabled={duration === undefined || !storedRecord}
                onClick={() => {
                  runEvaluation().catch((cause: unknown) =>
                    setLocalPersistenceError(
                      cause instanceof Error
                        ? cause.message
                        : 'Unable to persist evaluation result.',
                    ),
                  );
                }}
              >
                <ClipboardCheck className="mr-2 size-4" /> Run evaluation
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EvaluationHistory results={results} onInspect={inspectResult} />
      <p className="text-center text-xs text-muted-foreground">
        <ShieldCheck className="mr-1 inline size-3.5" /> Evaluations use recorded trace evidence
        only. No provider calls or model-generated judgements.
      </p>
    </div>
  );
}
