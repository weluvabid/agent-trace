import Link from 'next/link';
import { ExecutionInspectorRuntime } from '@/components/execution-inspector-runtime';

export default async function ExecutionPage({
  params,
}: {
  params: Promise<{ executionId: string }>;
}) {
  const { executionId } = await params;

  return (
    <div className="min-w-0 bg-background">
      <div className="mx-auto w-full max-w-screen-2xl px-4 pt-5 sm:px-6 lg:px-8">
        <div>
          <nav
            aria-label="Breadcrumb"
            className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"
          >
            <Link href="/" className="transition-colors hover:text-foreground">
              Executions
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Inspector</span>
          </nav>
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
