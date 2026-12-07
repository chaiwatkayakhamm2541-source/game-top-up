import type { Pool as PgPool, PoolClient, PoolConfig } from "pg";

/**
 * A `pg` Pool that never hands out a dead connection.
 *
 * Neon suspends the database after a few idle minutes and closes every open
 * connection. On Vercel the function is frozen between visits, so the pool's
 * own idle timer never runs and a connection killed by Neon stays in the pool.
 * The next visitor then got "Connection terminated unexpectedly": for sign-in
 * that meant `/api/auth/get-session` failed and the site showed "เข้าสู่ระบบ"
 * although the visitor's 60-day session was still valid (owner 2026-12-07:
 * "ต้องล็อกอินใหม่ทุกครั้ง").
 *
 * Fix: a connection that sat idle longer than `staleAfterMs` is checked with a
 * cheap `select 1` before use; if that fails it is thrown away and a fresh one
 * is opened. Idle errors are logged instead of crashing the function.
 */
export const STALE_AFTER_MS = 5_000;

type PoolCtor = new (config?: PoolConfig) => PgPool;
type ConnectCallback = (err: Error | undefined, client?: PoolClient, done?: (release?: boolean | Error) => void) => void;

export function createResilientPool(
  Pool: PoolCtor,
  config: PoolConfig,
  label: string,
  staleAfterMs = STALE_AFTER_MS,
): PgPool {
  const lastUsed = new WeakMap<PoolClient, number>();
  const pool = new Pool(config);
  const rawConnect = pool.connect.bind(pool) as () => Promise<PoolClient>;

  async function healthyClient(): Promise<PoolClient> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      const client = await rawConnect();
      const idleSince = lastUsed.get(client);
      if (idleSince !== undefined && Date.now() - idleSince > staleAfterMs) {
        try {
          await client.query("select 1");
        } catch (err) {
          lastError = err;
          console.error(`[${label}] dropped a stale Postgres connection`, (err as Error).message);
          client.release(true); // destroy it; the next loop opens a fresh one
          continue;
        }
      }
      const release = client.release.bind(client);
      client.release = (destroy?: boolean | Error) => {
        lastUsed.set(client, Date.now());
        return release(destroy);
      };
      return client;
    }
    throw lastError instanceof Error ? lastError : new Error("Could not get a Postgres connection");
  }

  // Same contract as pg's Pool#connect: a promise, or a node-style callback
  // (pg's own `pool.query` calls `this.connect(cb)`, so it goes through here too).
  pool.connect = ((cb?: ConnectCallback) => {
    const pending = healthyClient();
    if (!cb) return pending;
    pending.then(
      (client) => cb(undefined, client, client.release),
      (err: Error) => cb(err),
    );
    return undefined;
  }) as PgPool["connect"];

  pool.on("error", (err) => console.error(`[${label}] idle Postgres client error`, err.message));
  return pool;
}
