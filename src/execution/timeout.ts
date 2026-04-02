/**
 * Async generator timeout wrapper.
 *
 * Races each .next() call against a deadline. If the deadline passes
 * before the next value is yielded, throws ExecutionTimeoutError and
 * cleans up the inner generator.
 */

import { ExecutionTimeoutError } from '../shared/errors';

export async function* withTimeout<T>(
  generator: AsyncGenerator<T>,
  timeoutMs: number,
): AsyncGenerator<T> {
  const deadline = Date.now() + timeoutMs;

  try {
    while (true) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new ExecutionTimeoutError(timeoutMs);
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        generator.next(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new ExecutionTimeoutError(timeoutMs)),
            remaining,
          );
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });

      if (result.done) return;
      yield result.value;
    }
  } finally {
    await generator.return(undefined as T);
  }
}
