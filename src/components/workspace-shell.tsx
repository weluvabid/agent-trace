'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Bot, GitCompareArrows, Settings, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
  const activeLabel = routeLabel(pathname);

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon" variant="sidebar">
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
              className="ml-auto text-[10px] group-data-[collapsible=icon]:hidden"
            >
              BETA
            </Badge>
          </div>
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent>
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
          <SidebarSeparator />
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Execution runtime" disabled>
                  <Bot />
                  <span>Execution runtime</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <div className="rounded-lg border bg-background p-3 group-data-[collapsible=icon]:hidden">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="size-2 rounded-full bg-emerald-500" /> Browser worker online
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Persisted in this browser</p>
          </div>
          <p className="px-1 text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden">
            AgentTrace 0.2.0
          </p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <SidebarTrigger />
          <span className="text-sm text-muted-foreground">Workspace</span>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-medium">{activeLabel}</span>
          <div className="ml-auto hidden items-center gap-2 sm:flex">
            <Badge variant="outline">Browser runtime</Badge>
            <Badge variant="secondary">IndexedDB</Badge>
          </div>
        </header>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}
