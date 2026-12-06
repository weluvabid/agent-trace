'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { WORKSPACE_CHANNEL } from '@/config/channels';
import { Database, RotateCcw, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useExecutionStore } from '@/application/executions/execution-store';
import { deleteWorkspaceDatabase } from '@/persistence/database-config';
import { listSimulationRecords } from '@/persistence/database';
import { listWorkspaceRecords } from '@/persistence/workspace';
import { WORKSPACE_DATA_CHANGED } from '@/persistence/workspace-events';

interface WorkspaceCounts {
  readonly executions: number;
  readonly agents: number;
  readonly versions: number;
  readonly suites: number;
  readonly evaluations: number;
  readonly activeExecutions: number;
}

const EMPTY_COUNTS: WorkspaceCounts = {
  executions: 0,
  agents: 0,
  versions: 0,
  suites: 0,
  evaluations: 0,
  activeExecutions: 0,
};

async function loadWorkspaceCounts(): Promise<WorkspaceCounts> {
  const [executions, agents, versions, suites, evaluations] = await Promise.all([
    listSimulationRecords(),
    listWorkspaceRecords('agents'),
    listWorkspaceRecords('agentVersions'),
    listWorkspaceRecords('evaluationSuites'),
    listWorkspaceRecords('evaluationResults'),
  ]);

  return {
    executions: executions.length,
    agents: agents.length,
    versions: versions.length,
    suites: suites.length,
    evaluations: evaluations.length,
    activeExecutions: executions.filter(
      (record) =>
        record.execution.status === 'running' || record.execution.status === 'waiting_approval',
    ).length,
  };
}

export default function SettingsPage() {
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const resetStore = useExecutionStore((state) => state.reset);

  useEffect(() => {
    let active = true;
    let initialLoad = true;
    let refreshSequence = 0;
    const channel = new BroadcastChannel(WORKSPACE_CHANNEL);

    const refreshCounts = async (): Promise<void> => {
      const sequence = ++refreshSequence;

      try {
        const next = await loadWorkspaceCounts();

        if (active && sequence === refreshSequence) {
          setCounts(next);
          setError(null);
        }
      } catch (cause) {
        if (active && sequence === refreshSequence) {
          setError(cause instanceof Error ? cause.message : 'Unable to read workspace data.');
        }
      } finally {
        if (active && initialLoad && sequence === refreshSequence) {
          initialLoad = false;
          setLoading(false);
        }
      }
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') {
        void refreshCounts().catch(() => undefined);
      }
    };

    channel.addEventListener('message', () => {
      void refreshCounts().catch(() => undefined);
    });
    const onWorkspaceDataChanged = (): void => {
      void refreshCounts().catch(() => undefined);
    };

    window.addEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceDataChanged);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const refreshInterval = window.setInterval(() => {
      void refreshCounts().catch(() => undefined);
    }, 15_000);

    void refreshCounts().catch(() => undefined);

    return () => {
      active = false;
      channel.close();
      window.removeEventListener(WORKSPACE_DATA_CHANGED, onWorkspaceDataChanged);
      window.clearInterval(refreshInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  useEffect(() => {
    if (notice) toast.message(notice);
  }, [notice]);

  async function handleStopAll() {
    setStopConfirmOpen(false);
    setStopping(true);
    setError(null);
    setNotice('Sending cancellation to active execution workers…');

    try {
      const activeRecords = await listSimulationRecords();
      const executionIds = activeRecords
        .filter(
          (record) =>
            record.execution.status === 'running' || record.execution.status === 'waiting_approval',
        )
        .map((record) => record.execution.id);
      const channel = new BroadcastChannel(WORKSPACE_CHANNEL);

      // Every tab broadcasts to its worker; only the owning worker aborts an active run.
      // The loop below waits for the owner's durable terminal commit in IndexedDB.
      channel.postMessage({ type: 'workspace-stop-active-executions', executionIds });
      channel.close();

      const deadline = Date.now() + 15_000;
      let remaining = counts.activeExecutions;

      do {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
        const records = await listSimulationRecords();

        remaining = records.filter(
          (record) =>
            record.execution.status === 'running' || record.execution.status === 'waiting_approval',
        ).length;
        setCounts((current) => ({ ...current, activeExecutions: remaining }));
      } while (remaining > 0 && Date.now() < deadline);

      if (remaining > 0) {
        throw new Error(
          `${remaining} execution${remaining === 1 ? '' : 's'} did not stop within 15 seconds. Try again before resetting.`,
        );
      }

      setNotice('All active executions have stopped. You can now reset the workspace.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to stop active executions.');
    } finally {
      setStopping(false);
    }
  }

  async function handleReset() {
    setResetConfirmOpen(false);
    setResetting(true);
    setError(null);
    setNotice(null);

    try {
      await deleteWorkspaceDatabase(() => {
        setNotice('Waiting for another AgentTrace tab to release its database connection…');
      });
      resetStore();
      setCounts(EMPTY_COUNTS);
      setNotice('Local workspace reset successfully. A fresh empty database is ready.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to reset the local workspace.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          Workspace / Settings
        </p>
        <h1 className="mt-1 text-2xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage data stored locally by AgentTrace in this browser.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="size-4" /> Local workspace
          </CardTitle>
          <CardDescription>IndexedDB · Browser storage · Database version 3</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="divide-y rounded-md border px-4">
            {Object.entries(counts).map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-4 py-3 text-sm">
                <dt className="capitalize text-muted-foreground">
                  {label.replace(/([A-Z])/g, ' $1')}
                </dt>
                <dd className="font-mono font-semibold tabular-nums">{loading ? '—' : value}</dd>
              </div>
            ))}
          </dl>
          {counts.activeExecutions > 0 ? (
            <div className="rounded-md border p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold">
                  {counts.activeExecutions} active executions
                </h2>
                <p className="text-sm text-muted-foreground">
                  Stop running and approval-waiting executions across open AgentTrace tabs before
                  resetting.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStopConfirmOpen(true)}
                disabled={loading || stopping || resetting}
              >
                {stopping ? 'Stopping executions…' : 'Stop all active executions'}
              </Button>
            </div>
          ) : null}
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 size-5 text-destructive" />
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="text-sm font-semibold">Reset local workspace</h2>
                <p className="text-sm text-muted-foreground">
                  Permanently deletes all locally stored agents, versions, executions, trace events,
                  simulation configurations, evaluation suites and results, checkpoints, and request
                  history. API credentials in .env.local and application files are not affected.
                </p>
              </div>
            </div>
            <Button
              className="mt-4"
              variant="destructive"
              onClick={() => setResetConfirmOpen(true)}
              disabled={loading || resetting || stopping || counts.activeExecutions > 0}
            >
              <RotateCcw className="size-4" />
              {resetting ? 'Resetting workspace…' : 'Reset local workspace'}
            </Button>
          </div>
          <Dialog open={stopConfirmOpen} onOpenChange={setStopConfirmOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Stop active executions?</DialogTitle>
                <DialogDescription>
                  Stop all {counts.activeExecutions} active executions across AgentTrace tabs?
                  Running work will be cancelled.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setStopConfirmOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" onClick={handleStopAll}>
                  Stop executions
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reset local workspace?</DialogTitle>
                <DialogDescription>
                  This permanently deletes all locally stored agents, versions, executions, traces,
                  configurations, evaluation suites, results, checkpoints and request history. This
                  cannot be undone. API credentials and application files are not affected.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setResetConfirmOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" variant="destructive" onClick={handleReset}>
                  Reset workspace
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </main>
  );
}
