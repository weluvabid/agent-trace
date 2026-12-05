'use client';

import { Search, X } from 'lucide-react';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EXECUTION_STATUSES, type ExecutionStatus } from '@/domain/model';
import { formatExecutionStatus } from '@/lib/observability-labels';

interface ExecutionGridToolbarProps {
  readonly search: string;
  readonly selectedStatuses: ExecutionStatus[];
  readonly matchingCount: number;
  readonly onSearchChange: (value: string) => void;
  readonly onStatusesChange: (values: ExecutionStatus[]) => void;
  readonly onReset: () => void;
}

export function ExecutionGridToolbar({
  search,
  selectedStatuses,
  matchingCount,
  onSearchChange,
  onStatusesChange,
  onReset,
}: ExecutionGridToolbarProps) {
  const statusComboboxAnchor = useComboboxAnchor();

  return (
    <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start">
        <div className="relative w-full min-w-0 max-w-md">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-9"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search ID, tool, event, payload..."
            aria-label="Search executions"
          />
          {search ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-1 top-1 size-7"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </Button>
          ) : null}
        </div>
        <div className="w-full sm:max-w-sm">
          <Combobox
            multiple
            autoHighlight
            items={EXECUTION_STATUSES}
            value={selectedStatuses}
            onValueChange={(values) => onStatusesChange(values as ExecutionStatus[])}
          >
            <ComboboxChips
              ref={statusComboboxAnchor}
              className="min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs"
              aria-label="Filter executions by status"
            >
              <ComboboxValue>
                {(values) => (
                  <>
                    {values.map((status: string) => (
                      <ComboboxChip
                        key={status}
                        aria-label={`Remove ${formatExecutionStatus(status)} filter`}
                      >
                        {formatExecutionStatus(status)}
                      </ComboboxChip>
                    ))}
                    <ComboboxChipsInput
                      placeholder={values.length === 0 ? 'Filter by status…' : 'Add status…'}
                      aria-label="Add status filter"
                    />
                  </>
                )}
              </ComboboxValue>
            </ComboboxChips>
            <ComboboxContent anchor={statusComboboxAnchor}>
              <ComboboxEmpty>No matching statuses.</ComboboxEmpty>
              <ComboboxList>
                {(status) => (
                  <ComboboxItem key={status} value={status}>
                    {formatExecutionStatus(status)}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
          {selectedStatuses.length > 0 ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="mt-1 h-auto px-0 text-xs text-muted-foreground"
              onClick={() => onStatusesChange([])}
            >
              Clear status filters
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 xl:justify-end">
        <p className="text-xs text-muted-foreground">
          {matchingCount.toLocaleString()} matching executions
        </p>
        <Button type="button" size="sm" variant="outline" onClick={onReset}>
          Reset view
        </Button>
      </div>
    </div>
  );
}
