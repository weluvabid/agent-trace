import Link from 'next/link';
import { ArrowLeft, CheckCircle2, ClipboardCheck, Plus, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const suites = [
  {
    name: 'Research quality baseline',
    version: 'v3',
    assertions: 8,
    latest: 'Passed',
    passRate: '96.4%',
    updated: 'Dec 04, 2026',
  },
  {
    name: 'Tool safety checks',
    version: 'v2',
    assertions: 12,
    latest: 'Passed',
    passRate: '100%',
    updated: 'Dec 03, 2026',
  },
  {
    name: 'Support response policy',
    version: 'v5',
    assertions: 10,
    latest: 'Failed',
    passRate: '91.2%',
    updated: 'Dec 02, 2026',
  },
];

export default function EvaluationsPage() {
  return (
    <main className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-6">
        <Button asChild variant="ghost" size="icon" aria-label="Back to executions">
          <Link href="/">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <span className="text-sm font-medium">Evaluation workbench</span>
      </header>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs text-muted-foreground">QUALITY / EVALUATION</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Evaluation suites</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Versioned, deterministic checks for agent behaviour.
            </p>
          </div>
          <Button variant="outline" disabled className="gap-2">
            <Plus className="size-4" /> Suite editor next
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">Active suites</p>
              <p className="mt-1 text-2xl font-semibold">3</p>
            </CardContent>
          </Card>
          <Card className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">Assertions</p>
              <p className="mt-1 text-2xl font-semibold">30</p>
            </CardContent>
          </Card>
          <Card className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">Overall pass rate</p>
              <p className="mt-1 text-2xl font-semibold">95.8%</p>
            </CardContent>
          </Card>
        </div>
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="text-sm">Suites</CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Suite</TableHead>
                  <TableHead>Assertions</TableHead>
                  <TableHead>Latest run</TableHead>
                  <TableHead>Pass rate</TableHead>
                  <TableHead className="hidden sm:table-cell">Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suites.map((suite) => (
                  <TableRow key={suite.name}>
                    <TableCell>
                      <div className="font-medium">{suite.name}</div>
                      <div className="text-xs text-muted-foreground">{suite.version}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{suite.assertions}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          suite.latest === 'Passed'
                            ? 'border-emerald-900/70 text-emerald-400'
                            : 'border-red-900/70 text-red-400'
                        }
                      >
                        {suite.latest}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{suite.passRate}</TableCell>
                    <TableCell className="hidden text-xs text-muted-foreground sm:table-cell">
                      {suite.updated}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ClipboardCheck className="size-4" /> Supported deterministic assertions
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {[
              ['required_tool', 'Assert a tool was called'],
              ['forbidden_tool', 'Assert a tool was not called'],
              ['required_event', 'Require a trace event'],
              ['max_duration', 'Enforce an execution duration ceiling'],
              ['output_contains', 'Check final output for required content'],
            ].map(([name, description]) => (
              <div
                key={name}
                className="flex items-center justify-between rounded-md border px-3 py-2"
              >
                <div>
                  <p className="font-mono text-xs">{name}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
                <ShieldCheck className="size-4 text-muted-foreground" />
              </div>
            ))}
          </CardContent>
        </Card>
        <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <CheckCircle2 className="size-3.5" /> Historical suite versions and results are immutable.
        </p>
      </div>
    </main>
  );
}
