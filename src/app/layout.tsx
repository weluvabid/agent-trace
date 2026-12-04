import type { Metadata } from 'next';
import './globals.css';
import { WorkspaceShell } from '@/components/workspace-shell';

export const metadata: Metadata = {
  title: 'AgentTrace — Agent Observability',
  description: 'Inspect agent executions, evaluate behaviour, and investigate regressions.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">
        <WorkspaceShell>{children}</WorkspaceShell>
      </body>
    </html>
  );
}
