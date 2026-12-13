#!/usr/bin/env node
/**
 * Local stand-in for Neon's HTTP query API, for testing the Cloudflare build
 * (`wrangler dev`) against a plain local Postgres. Never used in production.
 *
 *   SHIM_DATABASE_URL=postgres://postgres@127.0.0.1:5433/shop node scripts/neon-http-shim.mjs
 *   # .dev.vars: DATABASE_URL=postgres://u:p@db.local/shop  NEON_FETCH_ENDPOINT=http://127.0.0.1:4444/sql
 *
 * Request: POST /sql {query, params} (or {queries:[...]}). Response: {fields:[{name,dataTypeID}],
 * rows:[[text,...]], command, rowCount} — values as raw text, like Neon.
 */
import http from "node:http";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.SHIM_DATABASE_URL, max: 10 });
const raw = { getTypeParser: () => (v) => v };
const port = Number(process.env.SHIM_PORT ?? 4444);

async function run(q) {
  if (process.env.SHIM_LOG) console.log("[q]", q.query.replace(/\s+/g, " ").slice(0, 90));
  const res = await pool.query({ text: q.query, values: q.params ?? [], rowMode: "array", types: raw });
  return {
    fields: res.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })),
    rows: res.rows,
    command: res.command,
    rowCount: res.rowCount,
  };
}

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      try {
        const data = JSON.parse(body);
        const out = Array.isArray(data.queries) ? { results: await Promise.all(data.queries.map(run)) } : await run(data);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(out));
      } catch (err) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: err.message, code: err.code }));
      }
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`[neon-shim] listening on ${port}`));
