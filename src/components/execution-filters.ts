import type { SimulationRecord } from '@/runtime/contracts';

function outcome(record: SimulationRecord): string {
  if (record.execution.status === 'waiting_approval') return 'approval required';

  if (record.execution.status === 'failed') return 'execution failed';

  if (record.events.some((event) => event.type === 'error')) return 'recovered after tool error';

  if (record.events.some((event) => event.type === 'output')) return 'output produced';

  return 'no output';
}

export function searchExecution(record: SimulationRecord, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();

  if (!needle) return true;

  const searchable = [
    record.execution.id,
    record.execution.agentVersionId,
    record.execution.status,
    outcome(record),
    ...record.events.map((event) => event.type),
    ...record.events.map((event) => JSON.stringify(event.payload)),
  ]
    .join(' ')
    .toLocaleLowerCase();

  return searchable.includes(needle);
}
