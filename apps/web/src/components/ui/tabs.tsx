'use client';

import { createContext, forwardRef, useContext, useId } from 'react';
import type { ComponentPropsWithoutRef, KeyboardEvent, ReactNode } from 'react';

import { cn } from '@web/lib/utils';

type TabsContextValue = Readonly<{
  id: string;
  onValueChange(value: string): void;
  value: string;
}>;

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext(): TabsContextValue {
  const context = useContext(TabsContext);
  if (context === null) throw new Error('Tabs components must be rendered inside Tabs.');
  return context;
}

export function Tabs({
  children,
  className,
  onValueChange,
  value,
}: Readonly<{
  children: ReactNode;
  className?: string;
  onValueChange(value: string): void;
  value: string;
}>) {
  const id = useId();
  return (
    <TabsContext.Provider value={{ id, onValueChange, value }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
}

export const TabsList = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<'div'>>(
  ({ className, ...props }, ref) => (
    <div className={cn('flex border-b', className)} ref={ref} role="tablist" {...props} />
  ),
);
TabsList.displayName = 'TabsList';

function moveTabFocus(event: KeyboardEvent<HTMLButtonElement>): void {
  const list = event.currentTarget.closest('[role="tablist"]');
  const tabs = Array.from(
    list?.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)') ?? [],
  );
  const index = tabs.indexOf(event.currentTarget);
  if (index < 0 || tabs.length === 0) return;

  let nextIndex: number | null = null;
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
  if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = tabs.length - 1;
  if (nextIndex === null) return;

  event.preventDefault();
  tabs[nextIndex]?.focus();
  tabs[nextIndex]?.click();
}

export const TabsTrigger = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<'button'> & Readonly<{ value: string }>
>(({ className, onClick, onKeyDown, value, ...props }, ref) => {
  const tabs = useTabsContext();
  const selected = tabs.value === value;
  return (
    <button
      aria-controls={`${tabs.id}-panel-${value}`}
      aria-selected={selected}
      className={cn(
        'motion-action min-h-11 border-b-2 border-transparent px-4 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        selected && 'border-primary text-foreground',
        className,
      )}
      id={`${tabs.id}-tab-${value}`}
      onClick={(event) => {
        tabs.onValueChange(value);
        onClick?.(event);
      }}
      onKeyDown={(event) => {
        moveTabFocus(event);
        onKeyDown?.(event);
      }}
      ref={ref}
      role="tab"
      tabIndex={selected ? 0 : -1}
      type="button"
      {...props}
    />
  );
});
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = forwardRef<
  HTMLDivElement,
  ComponentPropsWithoutRef<'div'> & Readonly<{ value: string }>
>(({ className, value, ...props }, ref) => {
  const tabs = useTabsContext();
  const selected = tabs.value === value;
  return (
    <div
      aria-labelledby={`${tabs.id}-tab-${value}`}
      className={cn('pt-5', className)}
      hidden={!selected}
      id={`${tabs.id}-panel-${value}`}
      ref={ref}
      role="tabpanel"
      tabIndex={0}
      {...props}
    />
  );
});
TabsContent.displayName = 'TabsContent';
