import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ExecutionInspector } from '@/components/execution-inspector';
import { demoScenarios } from '@/demo/scenarios';
import { reconstructTrace } from '@/trace-engine/reconstruct';

export default async function ExecutionPage({
  params,
}: {
  params: Promise<{ executionId: string }>;
}) {
  const { executionId } = await params;
  const scenario = demoScenarios.find((item) => item.execution.id === executionId);

  if (!scenario) {
    notFound();
  }

  const trace = reconstructTrace({ events: scenario.events });

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-6">
        <Button asChild variant="ghost" size="icon" aria-label="Back to executions">
          <Link href="/">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <span className="text-sm font-medium">Execution inspector</span>
        <Badge
          variant="outline"
          className={`ml-auto capitalize ${scenario.execution.status === 'completed' ? 'border-emerald-900/70 bg-emerald-950/40 text-emerald-400' : scenario.execution.status === 'failed' ? 'border-red-900/70 bg-red-950/40 text-red-400' : 'border-amber-900/70 bg-amber-950/40 text-amber-400'}`}
        >
          {scenario.execution.status.replaceAll('_', ' ')}
        </Badge>
      </header>
      <div className="mx-auto max-w-[1600px] px-4 pt-5 sm:px-6">
        <div>
          <div className="text-xs text-muted-foreground">EXECUTIONS / INSPECTOR</div>
          <h1 className="mt-1 break-all font-mono text-xl font-semibold">{executionId}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scenario.title} <span className="px-1">·</span>{' '}
            {scenario.execution.isSimulated ? 'Simulated execution' : 'Live provider execution'}
          </p>
        </div>
      </div>
      <ExecutionInspector scenario={scenario} trace={trace} />
    </div>
  );
}
