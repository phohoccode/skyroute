export function focusMainHeadingAfterDialogClose(): void {
  window.requestAnimationFrame(() => {
    const target =
      document.querySelector<HTMLElement>('main h1') ??
      document.querySelector<HTMLElement>('main [role="heading"]') ??
      document.querySelector<HTMLElement>('main');
    if (target === null) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  });
}
