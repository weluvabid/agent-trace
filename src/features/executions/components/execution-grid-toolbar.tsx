'use client';

import { Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MultiSelect } from '@/components/ui/multi-select';
import { EXECUTION_STATUSES, type ExecutionStatus } from '@/domain/model';
import { formatExecutionStatus } from '@/lib/observability-labels';

interface ExecutionGridToolbarProps {
  readonly search: string;
  readonly selectedStatuses: ExecutionStatus[];
  readonly onSearchChange: (value: string) => void;
  readonly onStatusesChange: (values: ExecutionStatus[]) => void;
  readonly onReset: () => void;
}

export function ExecutionGridToolbar({
  search,
  selectedStatuses,
  onSearchChange,
  onStatusesChange,
  onReset,
}: ExecutionGridToolbarProps) {
  return (
    <div className="grid min-w-0 gap-2 xl:grid-cols-[minmax(16rem,0.85fr)_minmax(16rem,1fr)_auto] xl:items-center">
      <div className="relative min-w-0">
        <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
        <Input
          className="pl-9 pr-9"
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
      <MultiSelect
        value={selectedStatuses}
        onValueChange={(values) => onStatusesChange(values as ExecutionStatus[])}
        options={EXECUTION_STATUSES.map((status) => ({
          value: status,
          label: formatExecutionStatus(status),
        }))}
        placeholder="All statuses"
        ariaLabel="Filter executions by status"
        singleLine
        maxCount={1}
      />
      <div className="flex min-w-0 items-center justify-end">
        <Button type="button" size="sm" variant="outline" onClick={onReset}>
          Reset view
        </Button>
      </div>
    </div>
  );
}
