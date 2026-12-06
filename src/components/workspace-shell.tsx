'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { WorkspaceRuntimeProvider } from '@/components/workspace-runtime-provider';
import { EvaluationWorkbench } from '@/components/evaluation-workbench';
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
  DropdownMenuShortcut,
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
  useSidebar,
} from '@/components/ui/sidebar';
import { recoverStaleExecutions } from '@/persistence/database';
import { recoverPageUnloadMarkers } from '@/persistence/unload-recovery';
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
        const unloadResult = await recoverPageUnloadMarkers();
        // Do not let the generic stale-lease path mark an explicitly unloaded job
        // as failed while its unload marker is waiting for the previous worker lock.
        const staleRecovered = unloadResult.pending === 0 ? await recoverStaleExecutions() : 0;
        const recovered = unloadResult.recovered + staleRecovered;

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
  { href: '/how-it-works', label: 'How this works', icon: CircleHelp },
] as const;

function WorkspaceNavigation({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isMobile, setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const dispatchCreate = useCallback((action: string): void => {
    setCreateMenuOpen(false);
    window.dispatchEvent(new CustomEvent('agenttrace:create', { detail: action }));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.isComposing)
        return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      const isEditing =
        target?.isContentEditable ||
        Boolean(
          target?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'),
        );

      if (createMenuOpen && /^[1-4]$/.test(event.key) && !isEditing) {
        event.preventDefault();
        dispatchCreate(
          (
            {
              '1': 'groq-task',
              '2': 'local-task',
              '3': 'evaluation',
              '4': 'suite',
            } as const
          )[event.key as '1' | '2' | '3' | '4'],
        );

        return;
      }

      if (
        isEditing ||
        createMenuOpen ||
        document.querySelector('[role="dialog"][data-state="open"]')
      )
        return;

      if (!createMenuOpen && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setCreateMenuOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createMenuOpen, dispatchCreate]);

  return (
    <>
      <WorkspaceRecoveryMonitor />
      <EvaluationWorkbench dialogsOnly />
      <Sidebar
        collapsible="icon"
        variant="sidebar"
        className="w-(--sidebar-width) shrink-0 bg-black"
      >
        <SidebarHeader>
          <div className="flex h-10 items-center gap-3 px-2 group-data-[collapsible=icon]:justify-center">
            <div
              role="img"
              aria-label="AgentTrace"
              className="size-7 shrink-0 bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: 'url(/brand/mark.svg)' }}
            />
            <span className="truncate text-base font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
              AgentTrace
            </span>
          </div>
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent className="min-w-0">
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarMenu>
              {navigation.map(({ href, label, icon: Icon }) => {
                const isActive =
                  href === '/'
                    ? pathname === '/' || pathname.startsWith('/executions/')
                    : pathname === href || pathname.startsWith(href);

                return (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton asChild isActive={isActive} tooltip={label}>
                      <Link
                        href={href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => {
                          if (isMobile) setOpenMobile(false);
                        }}
                      >
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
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
          <span className="text-sm font-medium text-foreground">Workspace</span>
          <div className="ml-auto flex items-center gap-2">
            <DropdownMenu open={createMenuOpen} onOpenChange={setCreateMenuOpen}>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="Open create menu"
                  aria-keyshortcuts="N"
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
                    <DropdownMenuShortcut>1</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => dispatchCreate('local-task')}>
                    <Cpu className="size-4" /> New Local Agent Task
                    <DropdownMenuShortcut>2</DropdownMenuShortcut>
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Evaluations</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => dispatchCreate('evaluation')}>
                    <ClipboardCheck className="size-4" /> New Evaluation
                    <DropdownMenuShortcut>3</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => dispatchCreate('suite')}>
                    <ListChecks className="size-4" /> New Evaluation Suite
                    <DropdownMenuShortcut>4</DropdownMenuShortcut>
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
              <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-0 overflow-hidden p-0">
                <DialogHeader className="shrink-0 border-b px-6 py-4">
                  <DialogTitle>Keyboard shortcuts and execution guide</DialogTitle>
                  <DialogDescription>
                    Navigate AgentTrace and understand the evidence recorded for each agent attempt.
                  </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
                  \n{' '}
                  <section aria-labelledby="keyboard-shortcuts-title" className="space-y-3">
                    <h3 id="keyboard-shortcuts-title" className="text-sm font-semibold">
                      Keyboard shortcuts
                    </h3>
                    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">Open creation menu</dt>
                        <dd>
                          <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs">
                            N
                          </kbd>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">Choose an action</dt>
                        <dd>
                          <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs">
                            1–4
                          </kbd>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">Close dialog or menu</dt>
                        <dd>
                          <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs">
                            Esc
                          </kbd>
                        </dd>
                      </div>
                    </dl>
                    <p className="text-xs text-muted-foreground">
                      Press N, then 1–4 to open a creation dialog. Use the arrow keys and Enter to
                      navigate the menu instead. Shortcuts are inactive while typing in a field.
                    </p>
                  </section>
                  <div className="border-t" />
                  <section aria-labelledby="execution-guide-title" className="space-y-3">
                    <h3 id="execution-guide-title" className="text-sm font-semibold">
                      How to read an execution
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Understand the lifecycle and evidence recorded for each agent attempt.
                    </p>
                    <div className="grid gap-4 text-sm sm:grid-cols-2">
                      <div className="space-y-1">
                        <h4 className="font-medium">Status</h4>
                        <p className="text-muted-foreground">
                          Where the run is in its lifecycle: queued, running, waiting for approval,
                          completed, cancelled or failed.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <h4 className="font-medium">Duration</h4>
                        <p className="text-muted-foreground">
                          Elapsed time for a finished run. Active runs show their current state.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <h4 className="font-medium">Tools and events</h4>
                        <p className="text-muted-foreground">
                          Tool calls are requested actions. Trace events record inputs, decisions,
                          approvals and results.
                        </p>
                      </div>
                      <div className="space-y-1">
                        <h4 className="font-medium">Outcome</h4>
                        <p className="text-muted-foreground">
                          The final output explains how the run ended or what it is waiting for.
                        </p>
                      </div>
                    </div>
                  </section>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </header>
        <div className="min-w-0 flex-1">
          <WorkspaceRuntimeProvider>{children}</WorkspaceRuntimeProvider>
        </div>
      </SidebarInset>
    </>
  );
}

export function WorkspaceShell({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <SidebarProvider>
      <WorkspaceNavigation>{children}</WorkspaceNavigation>
    </SidebarProvider>
  );
}
