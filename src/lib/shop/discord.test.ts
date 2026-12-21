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

test("daily report lists totals and open work, no mentions", async () => {
  const { dailyReportAlert } = await import("./discord.ts");
  const zero = { orders: 0, sales: 0, profit: 0, missingCost: 0 };
  const base = { date: "8/12/2026", yesterday: { orders: 3, sales: 450, profit: 40, missingCost: 1 }, month: zero, toTopUp: 2, slipsToCheck: 0, walletWaiting: 1, topPackages: [{ label: "60 Gems", gameName: "Animo", count: 5 }] };
  const body = dailyReportAlert(base, "https://shop.example");
  assert.deepEqual(body.allowed_mentions.parse, []);
  const field = (name: string) => body.embeds[0].fields.find((f) => f.name === name)!.value;
  assert.match(field("เมื่อวาน"), /3 ออเดอร์/);
  assert.match(field("เมื่อวาน"), /ไม่มีต้นทุน/);
  assert.match(field("งานค้าง"), /รอเติม 2/);
  assert.match(field("งานค้าง"), /R coin รอเติม 1/);
  assert.doesNotMatch(field("งานค้าง"), /สลิปรอตรวจ/);
  const quiet = dailyReportAlert({ ...base, toTopUp: 0, walletWaiting: 0 }, "");
  assert.match(quiet.embeds[0].fields.find((f) => f.name === "งานค้าง")!.value, /ไม่มีงานค้าง/);
  assert.equal(quiet.embeds[0].url, undefined);
});

test("hourly health check stays quiet when nothing needs an admin", async () => {
  const { healthAlert } = await import("./discord.ts");
  assert.equal(healthAlert({ sellableGames: 2, stuckPaid: [], stuckSlips: 0, stuckWallet: 0 }, "https://s.example"), null);
});

test("hourly health check lists stuck orders and a shop with nothing to sell", async () => {
  const { healthAlert } = await import("./discord.ts");
  const stuckPaid = Array.from({ length: 7 }, (_, i) => ({ id: `ORD-W-2612-0000${i}`, minutes: 40 + i }));
  const body = healthAlert({ sellableGames: 0, stuckPaid, stuckSlips: 2, stuckWallet: 1 }, "https://s.example");
  assert.ok(body);
  const text = body.embeds[0].description;
  assert.match(text, /ไม่มีเกมที่ลูกค้าซื้อได้/);
  assert.match(text, /ORD-W-2612-00000 \(40 นาที\)/);
  assert.match(text, /และอีก 2/);
  assert.match(text, /สลิปรอแอดมินตรวจ.* 2 ออเดอร์/);
  assert.match(text, /R coin .* 1 รายการ/);
  assert.equal(body.embeds[0].url, "https://s.example/admin");
  assert.deepEqual(body.allowed_mentions.parse, []);
});

test("hourly health check reports PlernPay refusals and packs sold below cost", async () => {
  const { healthAlert } = await import("./discord.ts");
  const body = healthAlert(
    {
      sellableGames: 1,
      stuckPaid: [],
      stuckSlips: 0,
      stuckWallet: 0,
      payFailsHour: 3,
      payFailText: "1012 Insufficient balance → เครดิต PlernPay ไม่พอ เติมเครดิตก่อน",
      lossPacks: ["Conquest 328 โทเคน"],
    },
    "https://s.example",
  );
  assert.ok(body);
  const text = body.embeds[0].description;
  assert.match(text, /PlernPay ไม่ยอมสร้าง QR 3 ครั้ง/);
  assert.match(text, /1012/);
  assert.match(text, /ราคาขายไม่คุ้มทุน: Conquest 328/);
});
