import assert from "node:assert/strict";
import { test } from "node:test";
import { isDiscordWebhook, orderAlert } from "./discord.ts";

test("accepts only Discord webhook URLs", () => {
  assert.equal(isDiscordWebhook("https://discord.com/api/webhooks/123456/abc_DEF-9"), true);
  assert.equal(isDiscordWebhook("https://discordapp.com/api/webhooks/1/x"), true);
  for (const bad of ["", "http://discord.com/api/webhooks/1/x", "https://evil.com/api/webhooks/1/x", "https://discord.com.evil.com/api/webhooks/1/x", "https://discord.com/channels/1/2"]) {
    assert.equal(isDiscordWebhook(bad), false, bad);
  }
});

test("alert says what to do next and never mentions anyone", () => {
  const order = { id: "ORD-W-2612-00001", lines: ["Animo · 60 Gems ×1"], price: 35, payment: "PlernPay", needsLink: false, hasLink: false };
  const body = orderAlert("paid", order, "https://shop.example");
  assert.deepEqual(body.allowed_mentions.parse, []);
  const embed = body.embeds[0];
  assert.match(embed.title, /ORD-W-2612-00001/);
  assert.equal(embed.url, "https://shop.example/admin");
  assert.match(embed.fields.find((f) => f.name === "ต้องทำ")!.value, /เติมให้ลูกค้า/);
  const waiting = orderAlert("paid", { ...order, needsLink: true }, "");
  assert.match(waiting.embeds[0].fields.find((f) => f.name === "ต้องทำ")!.value, /รอลูกค้าส่งลิงก์/);
  assert.equal(waiting.embeds[0].url, undefined);
});
