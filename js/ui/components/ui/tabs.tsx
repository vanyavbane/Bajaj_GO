import * as TabsPrimitive from '@radix-ui/react-tabs';
import type * as React from 'react';
import { cn } from '@/ui/lib/cn.js';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <div className="shrink-0 border-b border-border bg-background/60 px-5 py-2.5 sm:px-7">
      <TabsPrimitive.List
        data-slot="tabs-list"
        className={cn(
          'inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-muted p-1 text-muted-foreground',
          className
        )}
        {...props}
      />
    </div>
  );
}

export function TabsTrigger({ className, ...props }: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'inline-flex cursor-pointer items-center justify-center whitespace-nowrap rounded-md border border-transparent bg-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-all select-none hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:border-border/70 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn('flex flex-col gap-4 focus-visible:outline-none', className)}
      {...props}
    />
  );
}
