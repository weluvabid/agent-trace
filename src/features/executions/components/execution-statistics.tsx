import { Separator } from '@/components/ui/separator';
import type { PopulationStatistics } from '@/runtime/statistics';

interface ExecutionStatisticsProps {
  readonly statistics: PopulationStatistics;
}

export function ExecutionStatistics({ statistics }: ExecutionStatisticsProps) {
  const metrics = [
    ['Executions', String(statistics.sampleSize)],
    ['Completed', `${statistics.completed}/${statistics.sampleSize}`],
    ['Failed', String(statistics.failed)],
    [
      'Median duration',
      statistics.medianDurationMs ? `${(statistics.medianDurationMs / 1000).toFixed(2)}s` : '—',
    ],
  ] as const;

  return (
    <section aria-label="Execution statistics" className="rounded-lg border px-4">
      {metrics.map(([label, value], index) => (
        <div key={label}>
          <div className="flex items-center justify-between gap-4 py-3 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-mono font-semibold tabular-nums">{value}</span>
          </div>
          {index < metrics.length - 1 ? <Separator /> : null}
        </div>
      ))}
    </section>
  );
}
