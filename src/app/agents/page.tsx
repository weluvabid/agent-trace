'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bot, ExternalLink } from 'lucide-react';
import type { AgentVersion, EvaluationResult } from '@/domain/model';
import type { SimulationRecord } from '@/runtime/contracts';
import { listSimulationRecords } from '@/persistence/database';
import { listWorkspaceRecords } from '@/persistence/workspace';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface AgentRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export default function AgentsPage() {
  const [agents, setAgents] = useState<readonly AgentRecord[]>([]);
  const [versions, setVersions] = useState<readonly AgentVersion[]>([]);
  const [records, setRecords] = useState<readonly SimulationRecord[]>([]);
  const [evaluations, setEvaluations] = useState<readonly EvaluationResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    Promise.all([
      listWorkspaceRecords<AgentRecord>('agents'),
      listWorkspaceRecords<AgentVersion>('agentVersions'),
      listSimulationRecords(),
      listWorkspaceRecords<EvaluationResult>('evaluationResults'),
    ])
      .then(([agentRows, versionRows, executionRows, evaluationRows]) => {
        if (!active) return;

        setAgents(agentRows);
        setVersions(versionRows);
        setRecords(executionRows);
        setEvaluations(evaluationRows);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Unable to load agents.');
      });

    return () => {
      active = false;
    };
  }, []);

  const visibleAgents = agents.length
    ? agents
    : [
        {
          id: 'agent_groq',
          name: 'Groq research agent',
          description:
            'LLM-driven research agent using Groq inference and local fixture-backed tools.',
        },
        {
          id: 'agent_local_simulation',
          name: 'Local simulation agent',
          description: 'Rule-based agent policy used by the deterministic browser simulator.',
        },
      ];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          Workspace / Agents
        </p>
        <h1 className="mt-1 text-2xl font-semibold">Agent registry</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Agent identities, recorded versions and execution history in this browser workspace.
        </p>
      </header>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <section className="grid gap-4 md:grid-cols-2">
        {visibleAgents.map((agent) => {
          const agentVersions = versions.filter((version) => version.agentId === agent.id);
          const executions = records.filter((record) =>
            record.execution.agentVersionId.startsWith(agent.id),
          );
          const agentEvaluations = evaluations.filter((result) =>
            executions.some((record) => record.execution.id === result.executionId),
          );
          const latestEvaluation = agentEvaluations
            .slice()
            .sort((a, b) => Date.parse(b.evaluatedAt) - Date.parse(a.evaluatedAt))[0];
          const recent = executions
            .slice()
            .sort((a, b) => Date.parse(b.execution.startedAt) - Date.parse(a.execution.startedAt))
            .slice(0, 5);

          return (
            <Card key={agent.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bot className="size-4" />
                  {agent.name}
                </CardTitle>
                <p className="text-sm text-muted-foreground">{agent.description}</p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <p className="text-muted-foreground">Versions</p>
                    <p className="font-semibold">{agentVersions.length || '1'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Executions</p>
                    <p className="font-semibold">{executions.length}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Provider</p>
                    <p className="font-semibold">{agent.id === 'agent_groq' ? 'Groq' : 'Local'}</p>
                  </div>
                </div>
                <div className="rounded-md border px-3 py-2 text-xs">
                  <p className="text-muted-foreground">Latest evaluation</p>
                  <p className="mt-1 font-semibold">
                    {latestEvaluation
                      ? latestEvaluation.passed
                        ? 'Passed'
                        : 'Failed'
                      : 'Not evaluated'}
                  </p>
                  {latestEvaluation ? (
                    <p className="mt-1 text-muted-foreground">
                      {latestEvaluation.suiteId} ·{' '}
                      {new Date(latestEvaluation.evaluatedAt).toLocaleString()}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Versions
                  </h2>
                  {(agentVersions.length
                    ? agentVersions
                    : [
                        {
                          id: `${agent.id}_v1`,
                          agentId: agent.id,
                          version: '1.0.0',
                          configurationHash: 'Recorded on first run',
                          createdAt: '',
                        },
                      ]
                  ).map((version) => (
                    <div key={version.id} className="rounded-md border px-3 py-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">v{version.version}</span>
                        <span className="font-mono text-muted-foreground">
                          {version.configurationHash.slice(0, 12)}
                        </span>
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {version.createdAt
                          ? new Date(version.createdAt).toLocaleString()
                          : 'Available for new runs'}
                      </p>
                    </div>
                  ))}
                </div>
                {recent.length ? (
                  <div className="space-y-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Recent executions
                    </h2>
                    {recent.map((record) => (
                      <Link
                        key={record.execution.id}
                        href={`/executions/${record.execution.id}`}
                        className="flex items-center justify-between rounded-md border px-3 py-2 text-xs hover:bg-muted"
                      >
                        <span className="font-mono">{record.execution.id}</span>
                        <span className="flex items-center gap-1">
                          {record.execution.status}
                          <ExternalLink className="size-3" />
                        </span>
                      </Link>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
