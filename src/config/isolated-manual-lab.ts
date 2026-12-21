/** Explicitly provisioned, isolated local manual-test database only. */
export function isIsolatedManualLab(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'development' &&
    env.DELIVERY_MANUAL_LAB === 'local-synthetic-v1' &&
    env.DB_HOST === 'switches-delivery-local-db-1' &&
    env.DB_PORT === '3306' && env.DB_NAME === 'delivery_manual' &&
    env.DB_USER === 'manual_read' && env.DB_WRITE_USER === 'manual_app' &&
    !!env.DB_PASSWORD_FILE && !!env.DB_WRITE_PASSWORD_FILE
}
