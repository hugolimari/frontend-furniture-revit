// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../ErrorBoundary';

function ExplodingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Boom geometrico test');
  }
  return <div data-testid="healthy">OK Render</div>;
}

describe('ErrorBoundary', () => {
  let container: HTMLDivElement;
  let root: Root;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    consoleErrorSpy.mockRestore();
  });

  it('catches render errors cleanly, shows error message, and recovers on reset', () => {
    const onResetSpy = vi.fn();

    function TestHarness() {
      const [broken, setBroken] = useState(true);
      return (
        <ErrorBoundary
          scope="viewport"
          language="es"
          onReset={() => {
            onResetSpy();
            setBroken(false);
          }}
        >
          <ExplodingChild shouldThrow={broken} />
        </ErrorBoundary>
      );
    }

    act(() => {
      root.render(<TestHarness />);
    });

    const alertEl = container.querySelector('[role="alert"]');
    expect(alertEl).not.toBeNull();
    expect(alertEl?.textContent).toContain('No se pudo renderizar la vista 3D');
    expect(alertEl?.textContent).toContain('Boom geometrico test');

    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Restablecer plantilla')
    );
    expect(resetBtn).toBeDefined();

    act(() => {
      resetBtn?.click();
    });

    expect(onResetSpy).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="healthy"]')?.textContent).toBe('OK Render');
  });
});
