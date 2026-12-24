/**
 * Retry only a MariaDB deadlock reported after the transaction helper has
 * successfully rolled back. Unknown commit/rollback outcomes must propagate.
 */
export async function retryRolledBackOrderDeadlock<T>(transaction: () => Promise<T>, onRetry?: (error: unknown) => void): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await transaction();
    } catch (error) {
      const dbError = error as { code?: string; errno?: number } | null;
      const deadlock = dbError?.code === 'ER_LOCK_DEADLOCK' && dbError.errno === 1213;
      if (!deadlock || attempt >= 2) throw error;
      onRetry?.(error);
      await new Promise<void>(resolve => setTimeout(resolve, 10 * (attempt + 1)));
    }
  }
}
