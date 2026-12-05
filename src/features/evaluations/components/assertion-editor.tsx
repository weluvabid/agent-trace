import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatAssertionType, formatTraceEventType } from '@/lib/observability-labels';
import type { Assertion, TraceEventType } from '@/domain/model';
import {
  ASSERTION_TYPES,
  EVENT_TYPES,
  createAssertion,
  type AssertionType,
} from './model';

interface AssertionEditorProps {
  readonly assertion: Assertion;
  readonly onChange: (assertion: Assertion) => void;
  readonly onRemove: () => void;
}

export function AssertionEditor({
  assertion,
  onChange,
  onRemove,
}: AssertionEditorProps) {
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)_auto] sm:items-center">
      <Select
        value={assertion.type}
        onValueChange={(value) => onChange(createAssertion(value as AssertionType))}
      >
        <SelectTrigger aria-label="Assertion type">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ASSERTION_TYPES.map((type) => (
            <SelectItem key={type} value={type}>
              {formatAssertionType(type)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {assertion.type === 'required_event' ? (
        <Select
          value={assertion.event}
          onValueChange={(value) => onChange({ ...assertion, event: value as TraceEventType })}
        >
          <SelectTrigger aria-label="Required event type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EVENT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {formatTraceEventType(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : assertion.type === 'max_duration' ? (
        <Input
          aria-label="Maximum duration in milliseconds"
          type="number"
          min="0"
          value={assertion.milliseconds}
          onChange={(event) => onChange({ ...assertion, milliseconds: Number(event.target.value) })}
        />
      ) : (
        <Input
          aria-label={assertion.type === 'output_contains' ? 'Required output text' : 'Tool name'}
          value={assertion.type === 'output_contains' ? assertion.value : assertion.tool}
          onChange={(event) =>
            onChange(
              assertion.type === 'output_contains'
                ? { ...assertion, value: event.target.value }
                : { ...assertion, tool: event.target.value },
            )
          }
        />
      )}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Remove assertion"
        onClick={onRemove}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
