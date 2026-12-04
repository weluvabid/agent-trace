import Link from 'next/link';
import {
  Activity,
  ArrowDownUp,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Command,
  GitCompareArrows,
  Search,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const executions = [
  {
    id: 'ex_01JQ8K2N',
    agent: 'Research Assistant',
    version: 'v1.4.2',
    status: 'Completed',
    duration: '2.41s',
    time: '2 min ago',
    tools: '3 tools',
    outcome: 'Passed',
  },
  {
    id: 'ex_01JQ8K1P',
    agent: 'Support Triage',
    version: 'v2.1.0',
    status: 'Failed',
    duration: '8.02s',
    time: '8 min ago',
    tools: '4 tools',
    outcome: 'Tool timeout',
  },
  {
    id: 'ex_01JQ8JZ7',
    agent: 'Research Assistant',
    version: 'v1.4.2',
    status: 'Waiting approval',
    duration: '1.18s',
    time: '14 min ago',
    tools: '2 tools',
    outcome: 'Approval pending',
  },
  {
    id: 'ex_01JQ8JX3',
    agent: 'Invoice Extractor',
    version: 'v0.9.1',
    status: 'Completed',
    duration: '940ms',
    time: '21 min ago',
    tools: '2 tools',
    outcome: 'Passed',
  },
  {
    id: 'ex_01JQ8JV9',
    agent: 'Support Triage',
    version: 'v2.0.3',
    status: 'Completed',
    duration: '3.76s',
    time: '29 min ago',
    tools: '5 tools',
    outcome: 'Passed',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r bg-card lg:flex lg:flex-col">
        <div className="flex h-16 items-center gap-3 px-5">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Activity className="size-4" />
          </div>
          <span className="text-base font-semibold tracking-tight">AgentTrace</span>
          <Badge variant="secondary" className="ml-auto text-[10px]">
            BETA
          </Badge>
        </div>
        <Separator />
        <div className="px-3 py-5">
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Workspace
          </p>
          <nav className="space-y-1">
            <Button asChild variant="secondary" className="w-full justify-start gap-3">
              <Link href="/">
                <Activity className="size-4" /> Executions
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="w-full justify-start gap-3 text-muted-foreground"
            >
              <Link href="/evaluations">
                <ShieldCheck className="size-4" /> Evaluations
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              className="w-full justify-start gap-3 text-muted-foreground"
            >
              <Link href="/compare">
                <GitCompareArrows className="size-4" /> Comparisons
              </Link>
            </Button>
          </nav>
        </div>
        <Separator />
        <div className="px-3 py-5">
          <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Manage
          </p>
          <div className="flex items-center gap-3 px-2 py-2 text-sm text-muted-foreground">
            <Bot className="size-4" /> Agents{' '}
            <Badge variant="outline" className="ml-auto text-[10px]">
              Soon
            </Badge>
          </div>
        </div>
        <div className="mt-auto p-4">
          <div className="rounded-lg border bg-background p-3">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="size-2 rounded-full bg-emerald-500" /> Demo environment
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Deterministic simulated data</p>
          </div>
          <p className="mt-3 px-1 text-[11px] text-muted-foreground">AgentTrace 0.1.0</p>
        </div>
      </aside>

      <main className="lg:pl-60">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Workspace</span>
            <span>/</span>
            <span>Executions</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden gap-1.5 sm:inline-flex">
              <span className="size-1.5 rounded-full bg-emerald-500" /> Simulator online
            </Badge>
            <Badge variant="outline" className="gap-2">
              <Command className="size-3.5" /> Demo workspace
            </Badge>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 lg:p-8">
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span>OBSERVABILITY</span>
                <span>/</span>
                <span>EXECUTION LOG</span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Executions</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect agent runs, trace tool activity, and investigate failures.
              </p>
            </div>
            <Button asChild className="gap-2">
              <Link href="/scenarios">
                <Workflow className="size-4" /> Run demo scenario
              </Link>
            </Button>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="gap-2 py-4">
              <CardHeader className="flex flex-row items-center justify-between pb-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Total executions
                </CardTitle>
                <Activity className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">1,284</div>
                <p className="mt-1 text-xs text-muted-foreground">Across 3 registered agents</p>
              </CardContent>
            </Card>
            <Card className="gap-2 py-4">
              <CardHeader className="flex flex-row items-center justify-between pb-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Success rate
                </CardTitle>
                <CheckCircle2 className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">96.8%</div>
                <p className="mt-1 text-xs text-muted-foreground">+1.2% from previous period</p>
              </CardContent>
            </Card>
            <Card className="gap-2 py-4">
              <CardHeader className="flex flex-row items-center justify-between pb-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Failed runs
                </CardTitle>
                <CircleAlert className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">14</div>
                <p className="mt-1 text-xs text-muted-foreground">3 require investigation</p>
              </CardContent>
            </Card>
            <Card className="gap-2 py-4">
              <CardHeader className="flex flex-row items-center justify-between pb-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Median duration
                </CardTitle>
                <Clock3 className="size-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tabular-nums">2.34s</div>
                <p className="mt-1 text-xs text-muted-foreground">-180ms from previous period</p>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold">Recent executions</h2>
                <p className="text-xs text-muted-foreground">
                  Showing deterministic sample executions
                </p>
              </div>
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
                  <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input placeholder="Search executions..." className="pl-9" />
                </div>
                <Button variant="outline" size="icon" aria-label="Sort executions">
                  <ArrowDownUp className="size-4" />
                </Button>
              </div>
            </div>
            <Card className="gap-0 overflow-hidden py-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-36">Execution</TableHead>
                      <TableHead className="min-w-40">Agent</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead className="hidden md:table-cell">Activity</TableHead>
                      <TableHead className="hidden lg:table-cell">Started</TableHead>
                      <TableHead className="text-right">Outcome</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {executions.map((execution) => (
                      <TableRow key={execution.id} className="cursor-pointer">
                        <TableCell>
                          <Link
                            href={`/executions/${execution.id}`}
                            className="font-mono text-xs text-foreground hover:underline"
                          >
                            {execution.id}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{execution.agent}</div>
                          <div className="text-xs text-muted-foreground">{execution.version}</div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              execution.status === 'Completed'
                                ? 'border-emerald-900/70 bg-emerald-950/40 text-emerald-400'
                                : execution.status === 'Failed'
                                  ? 'border-red-900/70 bg-red-950/40 text-red-400'
                                  : 'border-amber-900/70 bg-amber-950/40 text-amber-400'
                            }
                          >
                            {execution.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {execution.duration}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground md:table-cell">
                          {execution.tools}
                        </TableCell>
                        <TableCell className="hidden text-xs text-muted-foreground lg:table-cell">
                          {execution.time}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {execution.outcome}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
                <span>5 of 1,284 executions</span>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  Refresh view <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
            </Card>
          </section>
          <p className="text-center text-[11px] text-muted-foreground">
            Sample data is simulated. No external model provider is connected.
          </p>
        </div>
      </main>
    </div>
  );
}
