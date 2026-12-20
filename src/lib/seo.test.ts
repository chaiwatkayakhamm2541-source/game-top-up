import { test } from "node:test";
import assert from "node:assert/strict";
import { robotsTxt, sitemapXml } from "./seo.ts";

test("robots.txt points at the sitemap and hides private pages", () => {
  const txt = robotsTxt("https://shop.example");
  assert.match(txt, /Sitemap: https:\/\/shop\.example\/sitemap\.xml/);
  assert.match(txt, /Disallow: \/admin/);
  assert.match(txt, /Disallow: \/order\//);
  assert.doesNotMatch(robotsTxt(""), /Sitemap/);
});

test("sitemap lists home, games and legal pages, skipping odd ids", () => {
  const xml = sitemapXml("https://shop.example", ["rov", "bad id<script>", "genshin-impact"]);
  assert.match(xml, /<loc>https:\/\/shop\.example\/<\/loc>/);
  assert.match(xml, /\/game\/rov</);
  assert.match(xml, /\/game\/genshin-impact</);
  assert.doesNotMatch(xml, /script/);
  assert.match(xml, /\/terms</);
});
