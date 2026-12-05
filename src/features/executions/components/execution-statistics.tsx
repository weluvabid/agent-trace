import { Card, CardContent } from '@/components/ui/card';
import type { PopulationStatistics } from '@/runtime/statistics';

interface ExecutionStatisticsProps {
  readonly statistics: PopulationStatistics;
}

export function ExecutionStatistics({ statistics }: ExecutionStatisticsProps) {
  const metrics = [
    ['Executions', String(statistics.sampleSize), 'Saved simulated attempts'],
    ['Completed', `${statistics.completed}/${statistics.sampleSize}`, 'Reached a completed state'],
    ['Failed', String(statistics.failed), 'Ended before producing a result'],
    [
      'Median duration',
      statistics.medianDurationMs ? `${(statistics.medianDurationMs / 1000).toFixed(2)}s` : '—',
      'Completed, failed or cancelled runs',
    ],
  ] as const;

  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map(([label, value, detail]) => (
        <Card key={label} className="py-4">
          <CardContent>
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
