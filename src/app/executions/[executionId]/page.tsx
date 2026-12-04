import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ExecutionInspectorRuntime } from '@/components/execution-inspector-runtime';

export default async function ExecutionPage({
  params,
}: {
  params: Promise<{ executionId: string }>;
}) {
  const { executionId } = await params;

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
        <Badge variant="outline" className="ml-auto">
          Persisted local execution
        </Badge>
      </header>
      <div className="mx-auto max-w-[1600px] px-4 pt-5 sm:px-6">
        <div>
          <div className="text-xs text-muted-foreground">EXECUTIONS / INSPECTOR</div>
          <h1 className="mt-1 break-all font-mono text-xl font-semibold">{executionId}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Execution data is loaded from this browser&apos;s IndexedDB workspace.
          </p>
        </div>
      </div>
      <ExecutionInspectorRuntime executionId={executionId} />
    </div>
  );
}
