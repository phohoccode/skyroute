'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'nextjs-toploader/app';

import { ConfirmationDialog } from '@web/components/ui/alert-dialog';

type UnsavedNavigationContextValue = Readonly<{
  registerBlocker(id: symbol): void;
  requestNavigation(href: string): boolean;
  unregisterBlocker(id: symbol): void;
}>;

const UnsavedNavigationContext = createContext<UnsavedNavigationContextValue | null>(null);

export function UnsavedNavigationGuardProvider({ children }: Readonly<{ children: ReactNode }>) {
  const router = useRouter();
  const blockers = useRef(new Set<symbol>());
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const registerBlocker = useCallback((id: symbol): void => {
    blockers.current.add(id);
  }, []);
  const unregisterBlocker = useCallback((id: symbol): void => {
    blockers.current.delete(id);
  }, []);
  const requestNavigation = useCallback((href: string): boolean => {
    if (blockers.current.size === 0) return false;
    setPendingHref(href);
    return true;
  }, []);
  const value = useMemo(
    () => ({ registerBlocker, requestNavigation, unregisterBlocker }),
    [registerBlocker, requestNavigation, unregisterBlocker],
  );

  return (
    <UnsavedNavigationContext.Provider value={value}>
      {children}
      <ConfirmationDialog
        actionLabel="Bỏ thay đổi và rời đi"
        description="Các thay đổi chưa lưu trong kế hoạch bay sẽ bị mất. Kế hoạch đã lưu trước đó không bị ảnh hưởng."
        intent="destructive"
        onConfirm={() => {
          const href = pendingHref;
          setPendingHref(null);
          if (href !== null) router.push(href);
        }}
        onOpenChange={(open) => !open && setPendingHref(null)}
        open={pendingHref !== null}
        title="Bỏ thay đổi chưa lưu?"
      />
    </UnsavedNavigationContext.Provider>
  );
}

export function useUnsavedNavigationBlocker(active: boolean): void {
  const context = useContext(UnsavedNavigationContext);
  const blockerId = useRef(Symbol('unsaved-navigation-blocker'));

  useEffect(() => {
    if (context === null || !active) return;
    const id = blockerId.current;
    context.registerBlocker(id);
    return () => context.unregisterBlocker(id);
  }, [active, context]);
}

export function useUnsavedNavigationRequest(): (href: string) => boolean {
  const context = useContext(UnsavedNavigationContext);
  return context?.requestNavigation ?? (() => false);
}
