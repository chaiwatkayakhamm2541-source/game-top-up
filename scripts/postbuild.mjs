#!/usr/bin/env node
/**
 * After `vite build`: host-specific extras.
 *
 * - Vercel (`.vercel/output` exists): copy the PGLite files and the slip OCR
 *   reader next to the function, as before.
 * - Cloudflare Workers (`.output/server/wrangler.json`): nothing to copy. The
 *   Worker always has DATABASE_URL (no PGLite) and can't run the OCR reader
 *   (slips without SlipOK wait for an admin).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const vercelFunc = join(root, ".vercel/output/functions/__server.func");

if (existsSync(vercelFunc)) {
  const pglite = join(root, "node_modules/@electric-sql/pglite/dist");
  for (const file of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    copyFileSync(join(pglite, file), join(vercelFunc, "_libs", file));
  }
  execFileSync(process.execPath, [join(root, "scripts/copy-slip-reader.mjs")], { stdio: "inherit" });
  console.log("[postbuild] Vercel function ready");
} else if (existsSync(join(root, ".output/server/wrangler.json"))) {
  console.log("[postbuild] Cloudflare Worker ready in .output/ (deploy: npx wrangler deploy)");
} else {
  console.error("[postbuild] no build output found");
  process.exit(1);
}
