import Link from 'next/link';
import { ArrowLeft, ArrowRight, FlaskConical, ShieldCheck, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { demoScenarios } from '@/demo/scenarios';

const icons = [ShieldCheck, Wrench, FlaskConical];

export default function ScenariosPage() {
  return (
    <main className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-6">
        <Button asChild variant="ghost" size="icon" aria-label="Back to executions">
          <Link href="/">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <span className="text-sm font-medium">Deterministic demo scenarios</span>
        <Badge variant="outline" className="ml-auto">
          No API keys required
        </Badge>
      </header>
      <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div>
          <p className="text-xs text-muted-foreground">DEMO / SCENARIOS</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Explore AgentTrace</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Each scenario is reproducible and explicitly simulated. No external inference provider
            is called.
          </p>
        </div>
        <div className="space-y-3">
          {demoScenarios.map((scenario, index) => {
            const Icon = icons[index] ?? FlaskConical;

            return (
              <Card key={scenario.id}>
                <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted">
                    <Icon className="size-5 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">{scenario.title}</h2>
                      <Badge variant="secondary">Simulated</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{scenario.description}</p>
                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">
                      {scenario.execution.id} · {scenario.events.length} events
                    </p>
                  </div>
                  <Button asChild variant="outline" className="gap-2">
                    <Link href={`/executions/${scenario.execution.id}`}>
                      Inspect trace <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </main>
  );
}
