const submittingForms = new WeakSet<HTMLFormElement>();

export function acquireFormSubmitLock(form: HTMLFormElement): (() => void) | null {
  if (submittingForms.has(form)) {
    return null;
  }

  submittingForms.add(form);
  return () => submittingForms.delete(form);
}
