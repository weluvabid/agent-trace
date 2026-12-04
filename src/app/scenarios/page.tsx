import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  GitCompareArrows,
  ShieldCheck,
  Workflow,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { demoScenarios } from '@/demo/scenarios';

const walkthrough = [
  {
    scenarioId: 'successful-research',
    step: '01',
    eyebrow: 'TRACE INSPECTION',
    title: 'Start with a successful execution',
    description:
      'Follow the request through planning, knowledge retrieval, evidence inspection and the final response.',
    outcome: 'Understand the shape of a healthy agent run.',
    icon: CheckCircle2,
  },
  {
    scenarioId: 'tool-retry-recovery',
    step: '02',
    eyebrow: 'FAILURE INVESTIGATION',
    title: 'Inspect a tool failure and recovery',
    description:
      'Find the timeout, inspect the retry attempt, and verify that the execution recovered without hiding the original failure.',
    outcome: 'Understand how failures remain visible in the trace.',
    icon: Wrench,
  },
  {
    scenarioId: 'approval-regression',
    step: '03',
    eyebrow: 'HUMAN CONTROL',
    title: 'Resolve approval, then inspect a regression',
    description:
      'Approve or reject a pending action in the inspector. Then compare the baseline and candidate agent versions.',
    outcome: 'See the execution lifecycle connect to version quality.',
    icon: GitCompareArrows,
  },
] as const;

export default function ScenariosPage() {
  return (
    <main className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-6">
        <Button asChild variant="ghost" size="icon" aria-label="Back to executions">
          <Link href="/">
            <Workflow className="size-4" />
          </Link>
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <span className="text-sm font-medium">Guided demo</span>
        <Badge variant="outline" className="ml-auto">
          No API keys required
        </Badge>
      </header>

      <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6 lg:p-8">
        <section className="max-w-3xl">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">
            AGENTTRACE / PRODUCT WALKTHROUGH
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            From execution to regression
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Explore the core observability workflow in three reproducible scenarios. Every run is
            deterministic and simulated; no external inference provider is called.
          </p>
        </section>

        <section className="space-y-3" aria-labelledby="walkthrough-heading">
          <div>
            <h2 id="walkthrough-heading" className="text-base font-semibold">
              Follow the walkthrough
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Start anywhere. Each step opens the relevant execution with its trace data.
            </p>
          </div>

          <div className="space-y-3">
            {walkthrough.map((step) => {
              const scenario = demoScenarios.find((item) => item.id === step.scenarioId);

              if (!scenario) {
                return null;
              }

              const Icon = step.icon;
              const toolCalls = scenario.events.filter(
                (event) => event.type === 'tool_call',
              ).length;

              return (
                <Card key={step.scenarioId} className="gap-0 py-0">
                  <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-muted">
                      <Icon className="size-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          STEP {step.step}
                        </span>
                        <Badge variant="secondary">{step.eyebrow}</Badge>
                        <Badge variant="outline">Simulated</Badge>
                      </div>
                      <h3 className="mt-1 font-semibold">{step.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground">
                        <span>{scenario.execution.id}</span>
                        <span>{scenario.events.length} events</span>
                        <span>{toolCalls} tool calls</span>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Look for:</span>{' '}
                        {step.outcome}
                      </p>
                    </div>
                    <Button asChild variant="outline" className="shrink-0 gap-2">
                      <Link href={`/executions/${scenario.execution.id}`}>
                        Inspect execution <ArrowRight className="size-4" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="space-y-3" aria-labelledby="quality-heading">
          <div>
            <h2 id="quality-heading" className="text-base font-semibold">
              Continue into quality analysis
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              These workbenches use the same deterministic demo dataset.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex size-9 items-center justify-center rounded-md border bg-muted">
                  <ShieldCheck className="size-4 text-muted-foreground" />
                </div>
                <CardTitle className="text-sm">Evaluate an execution</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Run versioned deterministic assertions against a completed trace and inspect
                  assertion-level evidence.
                </p>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" className="w-full justify-between">
                  <Link href="/evaluations">
                    Open evaluation workbench <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <div className="flex size-9 items-center justify-center rounded-md border bg-muted">
                  <GitCompareArrows className="size-4 text-muted-foreground" />
                </div>
                <CardTitle className="text-sm">Compare agent versions</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Compare paired baseline and candidate runs for structural changes and behavioural
                  regressions.
                </p>
              </CardHeader>
              <CardContent>
                <Button asChild variant="outline" className="w-full justify-between">
                  <Link href="/compare">
                    Open version comparison <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </section>

        <div className="rounded-lg border bg-card/50 p-4">
          <p className="text-xs font-semibold">Demo boundary</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Scenario events and comparison runs are fixtures. Approval actions mutate only the
            inspector's in-memory simulation state. No provider calls, external side effects or
            persistent execution records are created.
          </p>
        </div>
      </div>
    </main>
  );
}
