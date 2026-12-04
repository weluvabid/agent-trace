import Link from 'next/link';
import { ArrowLeft, ArrowDown, ArrowUp, GitCompareArrows, Minus, ShieldAlert } from 'lucide-react';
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

const changes = [
  {
    area: 'Tool calls',
    baseline: 'search_knowledge_base, fetch_document',
    candidate: 'search_knowledge_base, fetch_document, calculate_metric',
    status: 'Changed',
  },
  { area: 'Execution duration', baseline: '2.41s', candidate: '3.08s', status: '+27.8%' },
  { area: 'Evaluation pass rate', baseline: '100%', candidate: '87.5%', status: 'Regression' },
  { area: 'Trace event count', baseline: '8', candidate: '10', status: '+2 events' },
];

export default function ComparePage() {
  return (
    <main className="min-h-screen bg-background">
      <header className="flex h-14 items-center gap-3 border-b px-4 sm:px-6">
        <Button asChild variant="ghost" size="icon" aria-label="Back to executions">
          <Link href="/">
            <ArrowLeft className="size-4" />
          </Link>
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <span className="text-sm font-medium">Version comparison</span>
      </header>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
        <div>
          <p className="text-xs text-muted-foreground">QUALITY / REGRESSION ANALYSIS</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Compare agent versions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Understand what changed and whether the candidate regressed.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">Baseline</CardTitle>
                <Badge variant="secondary">Reference</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">Research Assistant</p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">v1.4.2 · cfg_7d9e2a</p>
              <p className="mt-3 text-xs text-muted-foreground">Execution ex_01JQ8K2N</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">Candidate</CardTitle>
                <Badge variant="outline">Under review</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-lg font-semibold">Research Assistant</p>
              <p className="mt-1 font-mono text-xs text-muted-foreground">v1.5.0 · cfg_b18f04</p>
              <p className="mt-3 text-xs text-muted-foreground">Execution ex_01JQ8K7D</p>
            </CardContent>
          </Card>
        </div>
        <Card className="border-amber-900/60">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
            <ShieldAlert className="size-5 shrink-0 text-amber-400" />
            <div className="flex-1">
              <p className="text-sm font-semibold">Behavioural regression detected</p>
              <p className="text-xs text-muted-foreground">
                Candidate pass rate dropped by 12.5 percentage points and execution duration
                increased by 27.8%.
              </p>
            </div>
            <Badge variant="outline" className="w-fit border-amber-900/70 text-amber-400">
              Review required
            </Badge>
          </CardContent>
        </Card>
        <Card className="gap-0 py-0">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <GitCompareArrows className="size-4" /> Structural differences
            </CardTitle>
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dimension</TableHead>
                  <TableHead>Baseline</TableHead>
                  <TableHead>Candidate</TableHead>
                  <TableHead>Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {changes.map((change) => (
                  <TableRow key={change.area}>
                    <TableCell className="font-medium">{change.area}</TableCell>
                    <TableCell className="max-w-52 text-xs text-muted-foreground">
                      {change.baseline}
                    </TableCell>
                    <TableCell className="max-w-52 text-xs">{change.candidate}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          change.status === 'Regression' ? 'border-red-900/70 text-red-400' : ''
                        }
                      >
                        {change.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">Pass rate delta</p>
              <p className="mt-1 flex items-center gap-1 text-xl font-semibold text-red-400">
                <ArrowDown className="size-4" /> -12.5%
              </p>
            </CardContent>
          </Card>
          <Card className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">Duration delta</p>
              <p className="mt-1 flex items-center gap-1 text-xl font-semibold text-amber-400">
                <ArrowUp className="size-4" /> +27.8%
              </p>
            </CardContent>
          </Card>
          <Card className="py-4">
            <CardContent>
              <p className="text-xs text-muted-foreground">Unchanged dimensions</p>
              <p className="mt-1 flex items-center gap-1 text-xl font-semibold">
                <Minus className="size-4" /> 4
              </p>
            </CardContent>
          </Card>
        </div>
        <p className="text-right text-xs text-muted-foreground">
          Comparison data shown here is deterministic demo output.
        </p>
      </div>
    </main>
  );
}
