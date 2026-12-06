import { Activity, Bot, GitCompareArrows, Settings, ShieldCheck, CircleHelp } from 'lucide-react';

export const workspaceNavigation = [
  { href: '/', label: 'Executions', icon: Activity },
  { href: '/agents', label: 'Agents', icon: Bot },
  { href: '/evaluations', label: 'Evaluations', icon: ShieldCheck },
  { href: '/compare', label: 'Comparisons', icon: GitCompareArrows },
  { href: '/settings', label: 'Settings', icon: Settings },
  { href: '/how-it-works', label: 'How this works', icon: CircleHelp },
] as const;
