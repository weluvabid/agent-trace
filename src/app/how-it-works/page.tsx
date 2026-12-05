import Link from 'next/link';
import { ArrowUpRight, Database, Fingerprint, Layers3, ShieldCheck, Workflow } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const decisions = [
  {
    icon: Layers3,
    title: 'Scenario-first tasks',
    body: 'I kept the prompt read-only because this workbench is about inspecting repeatable agent runs, not entering arbitrary chat prompts. Choosing a scenario still sends its canonical prompt through the normal provider route, and keeps the scenario, available tools and server-side check aligned.',
  },
  {
    icon: Fingerprint,
    title: 'Exact prompt validation',
    body: 'The API hashes the exact UTF-8 prompt with SHA-256 and checks the digest against a server-side allowlist before calling Groq. No trimming or normalisation happens first, so a changed prompt produces a different digest. The assistant and tool messages that follow remain part of the same conversation; they are not revalidated as new scenario prompts.',
  },
  {
    icon: Workflow,
    title: 'A runtime with a boundary',
    body: 'The agent chooses from the tools exposed to it; the runtime validates and executes those tool calls against local fixtures. Provider inference and tool execution are separate responsibilities, which keeps the same scenario useful with Groq and the deterministic local simulator.',
  },
  {
    icon: Database,
    title: 'Durable browser workspace',
    body: 'Execution records, trace events, checkpoints and evaluation snapshots are stored in IndexedDB. A dedicated worker owns execution work so navigation does not tie task lifetime to a page component. Workspace coordination and recovery let another open view observe durable progress.',
  },
  {
    icon: ShieldCheck,
    title: 'Human approval is part of the trace',
    body: 'A consequential action can pause at an approval request. The decision is recorded and sent back into the waiting conversation; rejection is an execution outcome, not a tool failure. The demo records the handoff and does not issue a real refund.',
  },
];

export default function HowItWorksPage() {
  return (
    <main className="mx-auto w-full max-w-4xl space-y-8 p-4 sm:p-6 lg:p-8">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          AgentTrace / Engineering
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">How this works</h1>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          AgentTrace is a browser-based workbench for running agent tasks, inspecting their traces
          and evaluating what happened. These are the engineering choices that shape it.
        </p>
        <Link
          href="https://github.com/weluvabid/agent-trace"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm font-medium underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground"
        >
          View the source on GitHub <ArrowUpRight className="size-3.5" />
        </Link>
      </header>

      <section className="space-y-3">
        <Card className="gap-3 py-4">
          <CardHeader className="px-5 pb-0">
            <CardTitle className="text-sm">Provider availability</CardTitle>
          </CardHeader>
          <CardContent className="px-5 text-sm leading-6 text-muted-foreground">
            Groq-backed runs use a shared model quota, so availability can be limited when that
            quota is exhausted or the provider is unavailable. The local agent simulator remains
            available through the dedicated Web Worker, allowing scenarios and trace inspection to
            continue without a Groq request.
          </CardContent>
        </Card>
        {decisions.map(({ icon: Icon, title, body }) => (
          <Card key={title} className="gap-3 py-4">
            <CardHeader className="px-5 pb-0">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Icon className="size-4 text-muted-foreground" /> {title}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5 text-sm leading-6 text-muted-foreground">
              {body}
            </CardContent>
          </Card>
        ))}
      </section>
    </main>
  );
}
