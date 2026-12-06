'use client';

import { Check, ClipboardCheck, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { formatEvaluationTimestamp } from '@/features/evaluations/model';
import {
  formatAssertionType,
  formatToolName,
  parseToolEvidence,
  TOOL_PRESENTATION,
} from '@/lib/observability-labels';
import type { EvaluationResult, EvaluationSuite } from '@/domain/model';

interface EvaluationResultPanelProps {
  readonly activeResult: EvaluationResult | undefined;
  readonly suite: EvaluationSuite;
}

export function EvaluationResultPanel({ activeResult }: EvaluationResultPanelProps) {
  return (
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
                                      TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION]
                                        .description
                                    }
                                  </p>
                                  <p className="mt-1 font-mono text-xs opacity-75">{tool}</p>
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
                              <PopoverContent align="start" className="max-w-[min(90vw,20rem)]">
                                <PopoverTitle>Expected tools</PopoverTitle>
                                <div className="mt-2 space-y-2">
                                  {expectedTools.map((tool) => (
                                    <div key={tool} className="min-w-0">
                                      <p className="text-sm font-medium">{formatToolName(tool)}</p>
                                      <p className="text-xs text-muted-foreground">
                                        {
                                          TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION]
                                            .description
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
                                      TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION]
                                        .description
                                    }
                                  </p>
                                  <p className="mt-1 font-mono text-xs opacity-75">{tool}</p>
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
                              <PopoverContent align="start" className="max-w-[min(90vw,20rem)]">
                                <PopoverTitle>Observed tools</PopoverTitle>
                                <div className="mt-2 space-y-2">
                                  {observedTools.map((tool) => (
                                    <div key={tool} className="min-w-0">
                                      <p className="text-sm font-medium">{formatToolName(tool)}</p>
                                      <p className="text-xs text-muted-foreground">
                                        {
                                          TOOL_PRESENTATION[tool as keyof typeof TOOL_PRESENTATION]
                                            .description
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
            Run the selected suite against a completed execution. The recorded result and assertion
            evidence will appear here.
          </p>
        </div>
      )}
    </section>
  );
}
