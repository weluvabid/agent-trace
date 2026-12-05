import { formatDecision, formatRequestedAction, formatToolName } from '@/lib/observability-labels';
import type { TraceEvent } from '@/domain/model';

export function formatTraceTimestamp(timestamp: string): string {
  const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }

  return new Intl.DateTimeFormat('en', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
    hour12: false,
  }).format(date);
}

export function getTraceEventSummary(event: TraceEvent): string {
  const payload = event.payload;

  if (typeof payload !== 'object' || payload === null) {
    return String(payload);
  }

  if ('tool' in payload && typeof payload.tool === 'string') {
    return formatToolName(payload.tool);
  }

  if ('text' in payload && typeof payload.text === 'string') {
    return payload.text;
  }

  if ('code' in payload && typeof payload.code === 'string') {
    return payload.code;
  }

  if ('decision' in payload && typeof payload.decision === 'string') {
    return formatDecision(payload.decision);
  }

  if ('requestedAction' in payload && typeof payload.requestedAction === 'string') {
    return formatRequestedAction(payload.requestedAction);
  }

  const fieldCount = Object.keys(payload).length;

  return `${fieldCount} payload field${fieldCount === 1 ? '' : 's'}`;
}
