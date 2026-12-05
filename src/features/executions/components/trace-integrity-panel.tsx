import { AlertTriangle, CheckCircle2, Clock3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ReconstructedTrace } from '@/domain/model';
import { formatTraceIssue } from '@/lib/observability-labels';

export function TraceIntegrityPanel({ trace }: { readonly trace: ReconstructedTrace }) {
  const hasIntegrityIssues = trace.issues.length > 0 || trace.gaps.length > 0;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm">Trace integrity</CardTitle>
          {hasIntegrityIssues ? (
            <Badge variant="destructive" className="text-[10px]">
              Attention required
            </Badge>
          ) : (
            <Badge variant="outline" className="border-emerald-900/70 text-emerald-400">
              <CheckCircle2 className="size-3" /> Valid
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-md border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Sequence gaps</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{trace.gaps.length}</p>
          </div>
          <div className="rounded-md border bg-card p-3">
            <p className="text-[11px] text-muted-foreground">Integrity issues</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{trace.issues.length}</p>
          </div>
        </div>
        {trace.gaps.map((gap) => (
          <div key={`${gap.fromSequence}-${gap.toSequence}`} className="flex gap-2 text-xs">
            <Clock3 className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
            <span>
              Missing sequence range{' '}
              <span className="font-mono">
                {gap.fromSequence}–{gap.toSequence}
              </span>
            </span>
          </div>
        ))}
        {trace.issues.map((issue, index) => (
          <div
            key={`${issue.code}-${issue.eventId}-${index}`}
            className="flex min-w-0 gap-2 text-xs"
          >
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-400" />
            <span className="min-w-0">
              <span className="font-medium">{formatTraceIssue(issue.code)}</span>
              <span className="mt-0.5 block break-words text-muted-foreground">{issue.detail}</span>
            </span>
          </div>
        ))}
        {!hasIntegrityIssues ? (
          <p className="text-xs text-muted-foreground">
            No sequence gaps or integrity violations were detected in this trace.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
