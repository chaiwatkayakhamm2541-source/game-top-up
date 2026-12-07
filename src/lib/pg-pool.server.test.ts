import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createResilientPool } from "./pg-pool.server.ts";

/** Minimal stand-in for pg's Pool: hands back idle clients like the real one. */
function fakePoolClass() {
  const made: FakeClient[] = [];
  class FakeClient {
    dead = false;
    destroyed = false;
    id = made.length + 1;
    release!: (destroy?: boolean | Error) => void;
    async query(text: string) {
      if (this.dead) throw new Error("Connection terminated unexpectedly");
      return { rows: [{ text, id: this.id }] };
    }
  }
  class FakePool extends EventEmitter {
    idle: FakeClient[] = [];
    async connect() {
      const client = this.idle.pop() ?? new FakeClient();
      if (!made.includes(client)) made.push(client);
      client.release = (destroy) => {
        if (destroy) client.destroyed = true;
        else this.idle.push(client);
      };
      return client;
    }
    query(text: string, cb: (err: Error | undefined, res?: unknown) => void) {
      // Real pg calls this.connect(cb) — must go through the patched connect.
      (this.connect as unknown as (cb: (err?: Error, client?: FakeClient) => void) => void)((err, client) => {
        if (err || !client) return cb(err);
        client.query(text).then(
          (res) => { client.release(); cb(undefined, res); },
          (e: Error) => { client.release(e); cb(e); },
        );
      });
    }
  }
  return { FakePool, made };
}

test("a connection Neon closed while idle is replaced, not handed out", async () => {
  const { FakePool, made } = fakePoolClass();
  const pool = createResilientPool(FakePool as any, {}, "test", 0) as any;
  const first = await pool.connect();
  first.release();
  await new Promise((r) => setTimeout(r, 5));
  made[0].dead = true; // Neon suspended and killed the socket
  const second = await pool.connect();
  assert.equal(made[0].destroyed, true);
  assert.notEqual(second, first);
  const res = await second.query("select now()");
  assert.equal(res.rows[0].id, 2);
});

test("pool.query (callback form) also gets a healthy connection", async () => {
  const { FakePool, made } = fakePoolClass();
  const pool = createResilientPool(FakePool as any, {}, "test", 0) as any;
  const c = await pool.connect();
  c.release();
  await new Promise((r) => setTimeout(r, 5));
  made[0].dead = true;
  const res = await new Promise<{ rows: { id: number }[] }>((resolve, reject) =>
    pool.query("select 1", (err: Error | undefined, r: { rows: { id: number }[] }) => (err ? reject(err) : resolve(r))),
  );
  assert.equal(res.rows[0].id, 2);
});

test("a recently used connection is reused without an extra check", async () => {
  const { FakePool, made } = fakePoolClass();
  const pool = createResilientPool(FakePool as any, {}, "test", 60_000) as any;
  const a = await pool.connect();
  a.release();
  const b = await pool.connect();
  assert.equal(a, b);
  assert.equal(made.length, 1);
});
