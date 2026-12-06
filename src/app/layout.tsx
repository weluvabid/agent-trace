import type { Metadata } from 'next';
import './globals.css';
import { WorkspaceShell } from '@/components/workspace-shell';
import { Toaster } from '@/components/ui/sonner';

export const metadata: Metadata = {
  title: 'AgentTrace — Agent Observability',
  description: 'Inspect agent executions, evaluate behaviour, and investigate regressions.',
  icons: {
    icon: '/brand/favicon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full overflow-hidden">
      <body className="h-full overflow-y-auto antialiased">
        <WorkspaceShell>{children}</WorkspaceShell>
        <Toaster theme="dark" position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
