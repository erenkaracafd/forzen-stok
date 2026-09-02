export interface InitializationGate<T> {
  ready(): Promise<T>;
}

/**
 * Shares one in-flight initialization across all callers. A failed attempt is
 * cleared so an explicit retry can initialize again.
 */
export function createInitializationGate<T>(initialize: () => Promise<T>): InitializationGate<T> {
  let initialization: Promise<T> | undefined;

  return {
    ready(): Promise<T> {
      initialization ??= initialize().catch((error: unknown) => {
        initialization = undefined;
        throw error;
      });
      return initialization;
    }
  };
}
