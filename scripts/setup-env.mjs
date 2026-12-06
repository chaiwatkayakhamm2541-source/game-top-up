#!/usr/bin/env node
/**
 * `npm run setup`: create .env from .env.example (if missing) with a fresh
 * random BETTER_AUTH_SECRET, and optionally the first admin email:
 *
 *   npm run setup -- you@example.com
 *
 * Never overwrites an existing .env.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const target = join(root, ".env");
if (existsSync(target)) {
  console.log(".env already exists — left unchanged.");
  process.exit(0);
}
const adminEmail = (process.argv[2] ?? "").trim().toLowerCase();
let text = readFileSync(join(root, ".env.example"), "utf8");
text = text.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${randomBytes(32).toString("hex")}`);
if (adminEmail) text = text.replace(/^ADMIN_EMAILS=.*$/m, `ADMIN_EMAILS=${adminEmail}`);
writeFileSync(target, text);
console.log("Created .env with a new BETTER_AUTH_SECRET" + (adminEmail ? ` and admin ${adminEmail}` : "") + ".");
console.log("Shop name, games, prices and PromptPay are set from the website: /admin");
