import { test } from "node:test";
import assert from "node:assert/strict";
import { absoluteUrl, shareMeta, SHOP_SHARE_IMAGE } from "./share-meta.ts";

const get = (meta: ReturnType<typeof shareMeta>, key: string) =>
  meta.find((m) => m.property === key || m.name === key)?.content;

test("shop card: absolute image, slogan without * marks", () => {
  const meta = shareMeta({
    origin: "https://shop.example",
    siteName: "RTS SPACE TOPUP",
    title: "RTS SPACE TOPUP",
    description: "เติมเกมไว ราคาถูก *สั่งเหมือนส่งยาน ขึ้นวงโคจร*",
    path: "/",
  });
  assert.equal(get(meta, "og:image"), `https://shop.example${SHOP_SHARE_IMAGE}`);
  assert.equal(get(meta, "twitter:image"), get(meta, "og:image"));
  assert.equal(get(meta, "og:description"), "เติมเกมไว ราคาถูก สั่งเหมือนส่งยาน ขึ้นวงโคจร");
  assert.equal(get(meta, "og:url"), "https://shop.example/");
  assert.equal(get(meta, "twitter:card"), "summary_large_image");
});

test("game card uses its own picture", () => {
  const meta = shareMeta({
    origin: "https://shop.example/",
    siteName: "RTS SPACE TOPUP",
    title: "เติม ROV",
    description: "x",
    image: "/og/game-rov-v1.jpg",
    path: "/game/rov",
  });
  assert.equal(get(meta, "og:image"), "https://shop.example/og/game-rov-v1.jpg");
  assert.equal(get(meta, "og:url"), "https://shop.example/game/rov");
});

test("absoluteUrl keeps full URLs", () => {
  assert.equal(absoluteUrl("https://a.b", "https://cdn.x/y.jpg"), "https://cdn.x/y.jpg");
  assert.equal(absoluteUrl("https://a.b", "og/x.jpg"), "https://a.b/og/x.jpg");
});
