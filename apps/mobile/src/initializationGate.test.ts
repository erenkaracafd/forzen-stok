import { describe, expect, it, vi } from 'vitest';
import { createInitializationGate } from './initializationGate.js';

describe('initialization gate', () => {
  it('makes concurrent operations wait for the same initialization', async () => {
    let finishInitialization: ((value: string) => void) | undefined;
    const initialize = vi.fn(() => new Promise<string>((resolve) => {
      finishInitialization = resolve;
    }));
    const gate = createInitializationGate(initialize);

    const first = gate.ready();
    const second = gate.ready();

    expect(initialize).toHaveBeenCalledTimes(1);
    finishInitialization?.('ready');
    await expect(Promise.all([first, second])).resolves.toEqual(['ready', 'ready']);
  });

  it('allows retry after initialization fails', async () => {
    const initialize = vi.fn()
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce('ready');
    const gate = createInitializationGate(initialize);

    await expect(gate.ready()).rejects.toThrow('temporary failure');
    await expect(gate.ready()).resolves.toBe('ready');
    expect(initialize).toHaveBeenCalledTimes(2);
  });
});
