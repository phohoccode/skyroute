import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const webRoot = resolve(__dirname, '..');
const sourceRoot = resolve(webRoot, 'src');

function sourceFiles(directory: string): readonly string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry);
    return statSync(path).isDirectory()
      ? sourceFiles(path)
      : ['.ts', '.tsx'].includes(extname(path))
        ? [path]
        : [];
  });
}

const files = sourceFiles(sourceRoot);

describe('dialog architecture', () => {
  it('keeps Radix primitives behind shared UI components', () => {
    const violations = files
      .filter(
        (file) => !relative(sourceRoot, file).replaceAll('\\', '/').startsWith('components/ui/'),
      )
      .filter((file) => readFileSync(file, 'utf8').includes('@radix-ui/react-dialog'));
    expect(violations).toEqual([]);
  });

  it('does not retain browser confirms or custom dialog semantics in feature code', () => {
    const violations = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return /window\.(confirm|alert|prompt)|role=["'](?:dialog|alertdialog)["']|aria-modal=/.test(
        source,
      )
        ? [relative(sourceRoot, file)]
        : [];
    });
    expect(violations).toEqual([]);
  });

  it('rejects unsafe modal architecture patterns', () => {
    const violations = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      const reasons = [
        /tabIndex=\{[1-9]/.test(source) ? 'positive-tab-index' : null,
        /z-\[(?:[1-9]\d{2,}|999)/.test(source) ? 'extreme-z-index' : null,
        /transition-all/.test(source) ? 'transition-all' : null,
      ].filter(Boolean);
      return reasons.map((reason) => `${relative(sourceRoot, file)}: ${reason}`);
    });
    expect(violations).toEqual([]);
  });

  it('disables dialog and sheet animation when reduced motion is requested', () => {
    const css = readFileSync(resolve(sourceRoot, 'app/globals.css'), 'utf8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('.ui-dialog-overlay');
    expect(css).toContain('.ui-dialog-content');
    expect(css).toContain('.ui-sheet-content');
    expect(css).toContain('animation: none !important');
  });
});
