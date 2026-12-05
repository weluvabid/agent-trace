'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Bot,
  ChevronDown,
  ClipboardCheck,
  Cpu,
  GitCompareArrows,
  ListChecks,
  Plus,
  Settings,
  ShieldCheck,
  CircleHelp,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { recoverStaleExecutions } from '@/persistence/database';
import { WORKSPACE_CHANNEL } from '@/config/channels';

function WorkspaceRecoveryMonitor() {
  useEffect(() => {
    let stopped = false;
    let running = false;
    const channel = new BroadcastChannel(WORKSPACE_CHANNEL);

    const check = async (): Promise<void> => {
      if (stopped || running || document.visibilityState === 'hidden') return;

      running = true;

      try {
        const recovered = await recoverStaleExecutions();

        if (recovered > 0) {
          channel.postMessage({ type: 'workspace-recovery', recovered });
        }
      } catch {
        // Recovery is best-effort here; the next low-priority pass retries it.
      } finally {
        running = false;
      }
    };

    const interval = window.setInterval(() => {
      check().catch(() => undefined);
    }, 15_000);
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'visible') check().catch(() => undefined);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    check().catch(() => undefined);

    return () => {
      stopped = true;
      channel.close();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return null;
}

const navigation = [
  { href: '/', label: 'Executions', icon: Activity },
  { href: '/agents', label: 'Agents', icon: Bot },
  { href: '/evaluations', label: 'Evaluations', icon: ShieldCheck },
  { href: '/compare', label: 'Comparisons', icon: GitCompareArrows },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

function routeLabel(pathname: string): string {
  if (pathname.startsWith('/agents')) return 'Agents';

  if (pathname.startsWith('/evaluations')) return 'Evaluations';

  if (pathname.startsWith('/compare')) return 'Comparisons';

  if (pathname.startsWith('/settings')) return 'Settings';

  if (pathname.startsWith('/executions/')) return 'Execution inspector';

  return 'Executions';
}

export function WorkspaceShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const dispatchCreate = (action: string): void => {
    const target = action === 'evaluation' || action === 'suite' ? '/evaluations' : '/';

    if (pathname === target) {
      window.dispatchEvent(new CustomEvent('agenttrace:create', { detail: action }));

      return;
    }

    window.sessionStorage.setItem('agenttrace:pending-create', action);
    router.push(target);
  };
  const activeLabel = routeLabel(pathname);

  return (
    <SidebarProvider>
      <WorkspaceRecoveryMonitor />
      <Sidebar
        collapsible="icon"
        variant="sidebar"
        className="w-(--sidebar-width) shrink-0 bg-black"
      >
        <SidebarHeader>
          <div className="flex h-10 items-center gap-3 px-2">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Activity className="size-4" />
            </div>
            <span className="truncate text-base font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
              AgentTrace
            </span>
            <Badge
              variant="secondary"
              className="ml-auto text-xs group-data-[collapsible=icon]:hidden"
            >
              BETA
            </Badge>
          </div>
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent className="min-w-0">
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarMenu>
              {navigation.map(({ href, label, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname === href || (href !== '/' && pathname.startsWith(href))}
                    tooltip={label}
                  >
                    <Link href={href}>
                      <Icon />
                      <span>{label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <div className="rounded-lg border bg-background p-3 group-data-[collapsible=icon]:hidden">
            <p className="text-xs font-medium">Local browser workspace</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Execution history is persisted in IndexedDB.
            </p>
          </div>
          <p className="px-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
            AgentTrace 0.2.0
          </p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0 flex w-auto min-h-svh flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <SidebarTrigger />
          <span className="text-sm text-muted-foreground">Workspace</span>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-medium">{activeLabel}</span>
          <div className="ml-auto flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="Open create menu"
                  variant="outline"
                  size="sm"
                  className="gap-3 px-3"
                >
                  <Plus className="size-4" />
                  <ChevronDown className="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Executions</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => dispatchCreate('groq-task')}>
                    <Bot className="size-4" /> New Groq Agent Task
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => dispatchCreate('local-task')}>
                    <Cpu className="size-4" /> New Local Agent Task
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Evaluations</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => dispatchCreate('evaluation')}>
                    <ClipboardCheck className="size-4" /> New Evaluation
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => dispatchCreate('suite')}>
                    <ListChecks className="size-4" /> New Evaluation Suite
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="How to read an execution"
                >
                  <CircleHelp className="size-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl">
                <DialogHeader>
                  <DialogTitle>How to read an execution</DialogTitle>
                  <DialogDescription>
                    Understand the lifecycle and evidence recorded for each agent attempt.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 text-sm sm:grid-cols-2">
                  <div className="space-y-1">
                    <h3 className="font-medium">Status</h3>
                    <p className="text-muted-foreground">
                      Where the run is in its lifecycle: queued, running, waiting for approval,
                      completed, cancelled or failed.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-medium">Duration</h3>
                    <p className="text-muted-foreground">
                      Elapsed time for a finished run. Active runs show their current state.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-medium">Tools and events</h3>
                    <p className="text-muted-foreground">
                      Tool calls are requested actions. Trace events record inputs, decisions,
                      approvals and results.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-medium">Outcome</h3>
                    <p className="text-muted-foreground">
                      The final output explains how the run ended or what it is waiting for.
                    </p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
            <div className="hidden items-center gap-2 sm:flex">
              <Badge variant="outline">Browser runtime</Badge>
              <Badge variant="secondary">IndexedDB</Badge>
            </div>
          </div>
        </header>
        <div className="min-w-0 flex-1">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
