'use client';

import { useMemo, useState } from 'react';
import { useTable, type PaginationState, type SortingState } from '@tanstack/react-table';
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
} from '@/components/reui/data-grid/data-grid';
import { DataGridTable } from '@/components/reui/data-grid/data-grid-table';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import type { ExecutionStatus } from '@/domain/model';
import type { SimulationRecord } from '@/runtime/contracts';
import { searchExecution } from '@/components/execution-filters';
import {
  buildExecutionGridRows,
  type ExecutionGridRow,
} from '@/features/executions/model/execution-grid';
import { EXECUTION_GRID_COLUMNS } from '@/features/executions/components/execution-grid-columns';
import { ExecutionGridPagination } from '@/features/executions/components/execution-grid-pagination';
import { ExecutionGridToolbar } from '@/features/executions/components/execution-grid-toolbar';

export function ExecutionGrid({ records }: { readonly records: readonly SimulationRecord[] }) {
  const [search, setSearch] = useState('');
  const [selectedStatuses, setSelectedStatuses] = useState<ExecutionStatus[]>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState<SortingState>([{ id: 'startedAt', desc: true }]);

  const filteredRecords = useMemo(
    () =>
      records.filter(
        (record) =>
          searchExecution(record, search) &&
          (selectedStatuses.length === 0 || selectedStatuses.includes(record.execution.status)),
      ),
    [records, search, selectedStatuses],
  );

  const rows = useMemo(() => buildExecutionGridRows(filteredRecords), [filteredRecords]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pagination.pageSize));
  const safePageIndex = Math.min(pagination.pageIndex, pageCount - 1);
  const safePagination =
    safePageIndex === pagination.pageIndex
      ? pagination
      : { ...pagination, pageIndex: safePageIndex };

  const table = useTable({
    features: dataGridFeatures,
    columns: EXECUTION_GRID_COLUMNS,
    data: rows,
    getRowId: (row: ExecutionGridRow) => row.id,
    pageCount,
    state: {
      pagination: safePagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
  });

  const changePage = (page: number): void => {
    setPagination((current) => ({ ...current, pageIndex: page - 1 }));
  };

  const resetView = (): void => {
    setSearch('');
    setSelectedStatuses([]);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
    setSorting([{ id: 'startedAt', desc: true }]);
  };

  return (
    <section className="space-y-3">
      <ExecutionGridToolbar
        search={search}
        selectedStatuses={selectedStatuses}
        matchingCount={filteredRecords.length}
        onSearchChange={(value) => {
          setSearch(value);
          setPagination((current) => ({ ...current, pageIndex: 0 }));
        }}
        onStatusesChange={(values) => {
          setSelectedStatuses(values);
          setPagination((current) => ({ ...current, pageIndex: 0 }));
        }}
        onReset={resetView}
      />

      <DataGrid
        table={table}
        recordCount={rows.length}
        tableLayout={{
          dense: true,
          rowBorder: true,
          headerBackground: false,
          width: 'auto',
        }}
        emptyMessage={
          records.length === 0
            ? 'No executions yet. Run a simulation to create your first execution.'
            : 'No executions match the current search and filters.'
        }
      >
        <DataGridContainer className="overflow-hidden rounded-lg border">
          <ScrollArea className="w-full">
            <DataGridTable />
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        </DataGridContainer>
      </DataGrid>

      <ExecutionGridPagination
        pageIndex={safePageIndex}
        pageSize={pagination.pageSize}
        pageCount={pageCount}
        rowCount={rows.length}
        onPageChange={changePage}
        onPageSizeChange={(pageSize) => setPagination({ pageIndex: 0, pageSize })}
      />
    </section>
  );
}
