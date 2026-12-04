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

const presets = [
  {
    step: '01',
    eyebrow: 'HEALTHY EXECUTION',
    title: 'Successful research',
    description:
      'Run a low-failure research task and inspect planning, retrieval, tool results and final output.',
    outcome: 'Understand the normal execution path.',
    icon: CheckCircle2,
  },
  {
    step: '02',
    eyebrow: 'RESILIENCE',
    title: 'Tool failure and recovery',
    description:
      'Increase tool failure probability, keep retries bounded and inspect recovered and exhausted retry paths.',
    outcome: 'Understand how retries affect reliability and latency.',
    icon: Wrench,
  },
  {
    step: '03',
    eyebrow: 'HUMAN CONTROL',
    title: 'Approval-gated execution',
    description:
      'Increase approval probability, resolve a persisted approval request and resume the same execution.',
    outcome: 'Understand the state machine and durable intervention history.',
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
        <span className="text-sm font-medium">Simulation playbook</span>
        <Badge variant="outline" className="ml-auto">
          Browser runtime
        </Badge>
      </header>
      <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6 lg:p-8">
        <section className="max-w-3xl">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground">
            AGENTTRACE / SIMULATION PLAYBOOK
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Explore agent behaviour, not canned traces
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            These are configuration recipes for the local stochastic runtime. Each run generates new
            events from a reproducible seed and persists the result in this browser.
          </p>
          <Button asChild className="mt-4">
            <Link href="/">
              Configure and run simulations <ArrowRight className="ml-2 size-4" />
            </Link>
          </Button>
        </section>
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Simulation recipes</h2>
          <div className="space-y-3">
            {presets.map((preset) => {
              const Icon = preset.icon;

              return (
                <Card key={preset.step} className="gap-0 py-0">
                  <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-muted">
                      <Icon className="size-5 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          RECIPE {preset.step}
                        </span>
                        <Badge variant="secondary">{preset.eyebrow}</Badge>
                      </div>
                      <h3 className="mt-1 font-semibold">{preset.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{preset.description}</p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Investigate:</span>{' '}
                        {preset.outcome}
                      </p>
                    </div>
                    <Button asChild variant="outline" className="shrink-0">
                      <Link href="/">
                        Configure <ArrowRight className="ml-2 size-4" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
        <section className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <ShieldCheck className="size-5 text-muted-foreground" />
              <CardTitle className="text-sm">Evaluate generated executions</CardTitle>
              <p className="text-sm text-muted-foreground">
                Run versioned deterministic assertions against persisted traces.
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
              <GitCompareArrows className="size-5 text-muted-foreground" />
              <CardTitle className="text-sm">Compare executions</CardTitle>
              <p className="text-sm text-muted-foreground">
                Compare generated traces and behavioural evaluation outcomes.
              </p>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="w-full justify-between">
                <Link href="/compare">
                  Open comparison workbench <ArrowRight className="size-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </section>
        <div className="rounded-lg border bg-card/50 p-4">
          <p className="text-xs font-semibold">Simulation boundary</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            The local runtime models agent execution mechanics using seeded probabilities and
            synthetic tools. It is not an LLM and its generated quality scores are not real-world
            model measurements. Records are stored locally in IndexedDB.
          </p>
        </div>
      </div>
    </main>
  );
}
