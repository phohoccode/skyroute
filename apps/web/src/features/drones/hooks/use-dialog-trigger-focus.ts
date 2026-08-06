import { useRef } from 'react';

export function useDialogTriggerFocus() {
  const triggerRef = useRef<HTMLElement | null>(null);

  const captureTrigger = () => {
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  const restoreTrigger = () => {
    window.requestAnimationFrame(() => {
      if (triggerRef.current?.isConnected === true) {
        triggerRef.current.focus({ preventScroll: true });
      }
      triggerRef.current = null;
    });
  };

  return { captureTrigger, restoreTrigger };
}
