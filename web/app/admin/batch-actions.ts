type BatchItem = { id: string; name: string };

export type BatchProgress = { completed: number; total: number };
export type BatchFailure = BatchItem & { error: string };

export async function runBatch<T extends BatchItem>(
  items: readonly T[],
  submit: (item: T) => Promise<unknown>,
  onProgress: (progress: BatchProgress) => void,
) {
  const succeeded: T[] = [];
  const failures: BatchFailure[] = [];
  onProgress({ completed: 0, total: items.length });
  // Publishing and deletion share a Release write lock. Let each request finish before sending the next.
  for (const item of items) {
    try {
      await submit(item);
      succeeded.push(item);
    } catch (error) {
      failures.push({ id: item.id, name: item.name, error: error instanceof Error ? error.message : '操作失败。' });
    }
    onProgress({ completed: succeeded.length + failures.length, total: items.length });
  }
  return { succeeded, failures };
}
