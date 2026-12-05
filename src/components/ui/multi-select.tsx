'use client';

/**
 * AgentTrace integration of sersavan/shadcn-multi-select-component.
 * Original project: https://github.com/sersavan/shadcn-multi-select-component (MIT).
 * Keeps the upstream interaction model and options API, using this project's shadcn primitives.
 */
import * as React from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { Check, ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface MultiSelectOption {
  readonly label: string;
  readonly value: string;
  readonly disabled?: boolean;
}

export interface MultiSelectProps {
  readonly options: readonly MultiSelectOption[];
  readonly value: readonly string[];
  readonly onValueChange: (values: string[]) => void;
  readonly placeholder?: string;
  readonly maxCount?: number;
  readonly singleLine?: boolean;
  readonly searchable?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly popoverClassName?: string;
  readonly ariaLabel?: string;
}

export function MultiSelect({
  options,
  value,
  onValueChange,
  placeholder = 'Select options',
  maxCount = 2,
  singleLine = false,
  searchable = true,
  disabled = false,
  className,
  popoverClassName,
  ariaLabel,
}: MultiSelectProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const statusId = React.useId();
  const selected = new Set(value);
  const visible = value.slice(0, maxCount);
  const overflow = Math.max(0, value.length - visible.length);
  const label = ariaLabel ?? placeholder;
  const selectedDescription = value
    .map((item) => options.find((option) => option.value === item)?.label)
    .filter(Boolean)
    .join(', ');

  const toggle = (next: string) => {
    const updated = selected.has(next) ? value.filter((item) => item !== next) : [...value, next];
    onValueChange(updated);
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={label}
            aria-describedby={statusId}
            disabled={disabled}
            className={cn(
              'h-10 w-full min-w-0 justify-between gap-2 px-2 font-normal hover:bg-background',
              className,
            )}
          >
            <span className={cn('flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden', singleLine && 'whitespace-nowrap')}>
              {visible.length ? (
                <span className={cn('flex min-w-0 items-center gap-1.5 overflow-hidden', singleLine && 'whitespace-nowrap')}>
                  {visible.map((item) => {
                    const option = options.find((entry) => entry.value === item);
                    if (!option) return null;
                    return (
                      <Badge key={item} variant="secondary" className="max-w-48 shrink-0 gap-1 rounded-md font-normal">
                        <span className="truncate">{option.label}</span>
                      </Badge>
                    );
                  })}
                  {overflow > 0 ? <Badge variant="outline" className="shrink-0 rounded-md font-normal">+{overflow}</Badge> : null}
                </span>
              ) : <span className="truncate text-muted-foreground">{placeholder}</span>}
            </span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className={cn('w-(--radix-popover-trigger-width) min-w-56 p-0', popoverClassName)}>
          <CommandPrimitive shouldFilter={searchable}>
            {searchable ? (
              <CommandPrimitive.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search options..."
                aria-label={`Search ${label.toLowerCase()}`}
                className="h-9 w-full border-0 border-b bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-0"
              />
            ) : null}
            <CommandPrimitive.List
              aria-label={label}
              aria-multiselectable="true"
              className="max-h-60 overflow-y-auto p-1"
            >
              <CommandPrimitive.Empty className="px-3 py-5 text-center text-sm text-muted-foreground">No options found.</CommandPrimitive.Empty>
              {options.map((option) => (
                <CommandPrimitive.Item
                  key={option.value}
                  value={`${option.label} ${option.value}`}
                  disabled={option.disabled}
                  onSelect={() => toggle(option.value)}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm outline-none aria-selected:bg-accent aria-selected:text-accent-foreground data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={cn('flex size-4 items-center justify-center rounded-[4px] border', selected.has(option.value) ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40')}
                  >
                    {selected.has(option.value) ? <Check className="size-3" /> : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <span className="sr-only">{selected.has(option.value) ? 'Selected' : 'Not selected'}</span>
                </CommandPrimitive.Item>
              ))}
            </CommandPrimitive.List>
            {value.length ? (
              <div className="border-t p-1">
                <Button type="button" variant="ghost" size="sm" className="h-8 w-full" onClick={() => onValueChange([])}>
                  Clear selections
                </Button>
              </div>
            ) : null}
          </CommandPrimitive>
        </PopoverContent>
      </Popover>
      <span id={statusId} className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {value.length === 0
          ? `No ${label.toLowerCase()} selected`
          : `${value.length} selected: ${selectedDescription}`}
      </span>
    </>
  );
}
