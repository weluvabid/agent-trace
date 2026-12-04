"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface CollapsibleCardProps {
  readonly ariaLabel: string;
  readonly header: ReactNode;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: ReactNode;
}

/** ReUI c-collapsible-4 card pattern, adapted to the project's Radix shadcn primitives. */
export function CollapsibleCard({
  ariaLabel,
  header,
  open,
  onOpenChange,
  children,
}: CollapsibleCardProps) {
  return (
    <div className="pb-5">
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <Card
          className={`relative gap-0 overflow-visible py-0 transition-colors ${
            open ? "border-ring/50" : ""
          }`}
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              aria-label={`${open ? "Collapse" : "Expand"} ${ariaLabel}`}
              className="block w-full rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <CardHeader className="min-w-0 px-4 py-3 sm:px-5">
                {header}
              </CardHeader>
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent>
            {open ? <div className="min-w-0 border-t">{children}</div> : null}
          </CollapsibleContent>

          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`${open ? "Collapse" : "Expand"} ${ariaLabel}`}
              className="group absolute bottom-0 left-1/2 z-10 size-8 -translate-x-1/2 translate-y-1/2 rounded-full bg-background shadow-sm"
            >
              <ChevronDown
                className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </Button>
          </CollapsibleTrigger>
        </Card>
      </Collapsible>
    </div>
  );
}
