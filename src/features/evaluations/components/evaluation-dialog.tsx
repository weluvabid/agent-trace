'use client';

import { Check, CheckCircle2, ChevronDown, ClipboardCheck, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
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
import { assertionValue, formatEvaluationTimestamp } from '@/features/evaluations/model';
import {
  formatAssertionType,
  formatExecutionStatus,
  formatToolName,
  parseToolEvidence,
  TOOL_PRESENTATION,
} from '@/lib/observability-labels';
import type { EvaluationResult, EvaluationSuite } from '@/domain/model';
import type { ExecutionViewModel, SimulationRecord } from '@/runtime/contracts';

interface EvaluationDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly mode: 'new' | 'inspect';
  readonly suites: readonly EvaluationSuite[];
  readonly suite: EvaluationSuite;
  readonly records: readonly SimulationRecord[];
  readonly executionId: string;
  readonly scenario: ExecutionViewModel;
  readonly duration: number | undefined;
  readonly storedRecord: SimulationRecord | undefined;
  readonly activeResult: EvaluationResult | undefined;
  readonly assertionsOpen: boolean;
  readonly onSuiteChange: (value: string) => void;
  readonly onVersionChange: (value: string) => void;
  readonly onExecutionChange: (value: string) => void;
  readonly onAssertionsOpenChange: (open: boolean) => void;
  readonly onCreateVersion: () => void;
  readonly onClose: () => void;
  readonly onRunEvaluation: () => void;
}

export function EvaluationDialog({
  open,
  onOpenChange,
  mode,
  suites,
  suite,
  records,
  executionId,
  scenario,
  duration,
  storedRecord,
  activeResult,
  assertionsOpen,
  onSuiteChange,
  onVersionChange,
  onExecutionChange,
  onAssertionsOpenChange,
  onCreateVersion,
  onClose,
  onRunEvaluation,
}: EvaluationDialogProps) {
  const suiteChoices = [...new Map(suites.map((item) => [item.id, item])).values()];
  const suiteVersions = suites
    .filter((item) => item.id === suite.id)
    .sort((left, right) => left.version - right.version);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(92dvh,900px)] w-[calc(100%-1rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100%-3rem)]">
        <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 text-left sm:px-6">
          <DialogTitle>{mode === 'inspect' ? 'Evaluation details' : 'Run evaluation'}</DialogTitle>
          <DialogDescription>
            {mode === 'inspect'
              ? 'Inspect the immutable result, execution provenance and assertion evidence.'
              : 'Choose an evaluation criteria set, version and persisted execution.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Evaluation configuration</h3>
              {mode === 'inspect' && activeResult ? (
                <Badge variant={activeResult.passed ? 'default' : 'destructive'}>
                  {activeResult.passed ? 'PASSED' : 'FAILED'}
                </Badge>
              ) : null}
            </div>

            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <Field className="min-w-0">
                <FieldLabel htmlFor="evaluation-suite">Criteria set</FieldLabel>
                <Select
                  value={suite.id}
                  disabled={mode === 'inspect'}
                  onValueChange={(value) => {
                    onSuiteChange(value);
                  }}
                >
                  <SelectTrigger id="evaluation-suite" className="w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {suiteChoices.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field className="min-w-0">
                <FieldLabel htmlFor="evaluation-execution">Execution</FieldLabel>
                <Select
                  value={
                    mode === 'inspect' ? (activeResult?.executionId ?? executionId) : executionId
                  }
                  disabled={mode === 'inspect'}
                  onValueChange={(value) => {
                    onExecutionChange(value);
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
                  {mode === 'inspect' ? 'Recorded execution' : scenario.title}
                </span>
                <Badge variant="outline">
                  {formatExecutionStatus(
                    mode === 'inspect'
                      ? (activeResult?.executionStatus ?? scenario.execution.status)
                      : scenario.execution.status,
                  )}
                </Badge>
              </div>
              <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                {mode === 'inspect' ? activeResult?.executionId : scenario.execution.id}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {mode === 'inspect'
                  ? `${activeResult?.traceSnapshot?.length ?? 0} events · ${activeResult?.durationMs === undefined ? 'Duration unavailable' : `${activeResult.durationMs.toLocaleString()} ms`}`
                  : `${scenario.events.length} events · ${scenario.events.filter((event) => event.type === 'tool_call').length} tool calls · ${duration === undefined ? 'Duration unavailable' : `${duration.toLocaleString()} ms`}`}
              </p>
            </div>

            {mode === 'new' ? (
              <div className="flex flex-col gap-2">
                <FieldLabel htmlFor="evaluation-version">Version</FieldLabel>
                <Select
                  value={String(suite.version)}
                  onValueChange={(value) => {
                    if (value === 'create-new-version') {
                      onCreateVersion();
                    } else {
                      onVersionChange(value);
                    }
                  }}
                >
                  <SelectTrigger id="evaluation-version" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {suiteVersions.map((version) => (
                      <SelectItem key={version.version} value={String(version.version)}>
                        v{version.version}
                      </SelectItem>
                    ))}
                    <SelectItem value="create-new-version">
                      <Plus className="size-4" /> Create New Version
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <Collapsible
              open={assertionsOpen}
              onOpenChange={onAssertionsOpenChange}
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
                  {mode === 'inspect' ? (
                    <Badge variant="secondary">
                      v{activeResult?.suiteVersion ?? suite.version}
                    </Badge>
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
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          {mode === 'new' ? (
            <Button
              type="button"
              disabled={duration === undefined || !storedRecord}
              onClick={onRunEvaluation}
            >
              <ClipboardCheck className="mr-2 size-4" /> Run evaluation
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
