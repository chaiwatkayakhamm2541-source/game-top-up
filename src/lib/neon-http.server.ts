/**
 * Neon over HTTPS (Cloudflare Workers, owner 2026-12-13: moved off Vercel).
 *
 * A Worker may not reuse a TCP socket opened while serving another visitor
 * ("Cannot perform I/O on behalf of a different request"), so the `pg` Pool the
 * Vercel build keeps open between visits cannot be used there. Neon's HTTP
 * endpoint needs no open connection at all: every query is one HTTPS call, so
 * nothing goes stale when Neon suspends the database either.
 *
 * The shop runs no multi-statement transactions (every money step is ONE SQL
 * statement, see coins.server.ts), and Better Auth's Postgres adapter does not
 * open transactions unless asked, so plain one-shot queries cover everything.
 *
 * `NEON_FETCH_ENDPOINT` points the driver at a local stand-in for Neon's API
 * (scripts/neon-http-shim.mjs) for tests; it is never set in production.
 */
import { neon, neonConfig, types as pgTypes } from "@neondatabase/serverless";
import {
  type DatabaseConnection,
  type DatabaseIntrospector,
  type Dialect,
  type Driver,
  type Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type QueryCompiler,
  type QueryResult,
  type CompiledQuery,
} from "kysely";

import { isLoopbackUrl, isProductionDeploy } from "./runtime";
export { isWorkersRuntime } from "./runtime";

// Same result shapes as the pg / PGLite paths in db.ts (int8 -> number,
// date / interval -> text), so pages see identical values on every host.
const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const identity = (v: string) => v;
const shopTypes = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (oid === OID_INT8) return Number;
    if (oid === OID_DATE || oid === OID_INTERVAL) return identity;
    return (pgTypes.getTypeParser as (o: number, f?: string) => (v: string) => unknown)(oid, format ?? "text");
  },
};

type FullResult = { rows: Record<string, unknown>[]; rowCount: number | null; command: string };

function configureEndpoint() {
  const local = typeof process !== "undefined" ? process.env.NEON_FETCH_ENDPOINT?.trim() : undefined;
  // Every query carries the full DATABASE_URL: only ever send it to this machine.
  if (local && isLoopbackUrl(local) && !isProductionDeploy()) neonConfig.fetchEndpoint = local;
}

/** One-shot query runner over Neon's HTTP API. */
export function neonHttpRunner(connectionString: string) {
  configureEndpoint();
  const sql = neon(connectionString, { fullResults: true, types: shopTypes as never });
  return async (text: string, params: unknown[]): Promise<FullResult> => {
    const res = (await sql.query(text, params as never[])) as unknown as FullResult;
    return res;
  };
}

/** Kysely dialect for Better Auth over Neon HTTP. Transactions are refused (none are used). */
export function neonHttpDialect(connectionString: string): Dialect {
  const run = neonHttpRunner(connectionString);
  const connection: DatabaseConnection = {
    async executeQuery<O>(compiled: CompiledQuery): Promise<QueryResult<O>> {
      const res = await run(compiled.sql, [...compiled.parameters]);
      const changed = /^(INSERT|UPDATE|DELETE|MERGE)/i.test(res.command ?? "");
      return changed && res.rowCount != null
        ? { rows: res.rows as O[], numAffectedRows: BigInt(res.rowCount) }
        : { rows: res.rows as O[] };
    },
    // eslint-disable-next-line require-yield
    async *streamQuery<O>(): AsyncIterableIterator<QueryResult<O>> {
      throw new Error("streaming queries are not supported over Neon HTTP");
    },
  };
  const driver: Driver = {
    async init() {},
    async acquireConnection() {
      return connection;
    },
    async releaseConnection() {},
    async beginTransaction() {
      throw new Error("transactions are not supported over Neon HTTP");
    },
    async commitTransaction() {},
    async rollbackTransaction() {},
    async destroy() {},
  };
  return {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => driver,
    createQueryCompiler: (): QueryCompiler => new PostgresQueryCompiler(),
    createIntrospector: (db: Kysely<unknown>): DatabaseIntrospector => new PostgresIntrospector(db),
  };
}
