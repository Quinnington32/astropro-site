import { test } from "node:test";
import assert from "node:assert/strict";
import { newCode, normEmail, bearer, verifyAppleToken } from "../worker/app.mjs";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
async function keypair() {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  return { priv: kp.privateKey, jwks: { keys: [jwk] } };
}
async function token(priv, claims, head = { alg: "RS256", kid: "k1" }) {
  const h = b64u(JSON.stringify(head)), p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", priv, new TextEncoder().encode(h + "." + p));
  return h + "." + p + "." + b64u(sig);
}
const base = { iss: "https://appleid.apple.com", aud: "com.example.app", sub: "001.abc", email: "Maya@Kent.edu", exp: Math.floor(Date.now() / 1000) + 600 };

test("codes are six digits", () => {
  for (let i = 0; i < 200; i++) assert.match(newCode(), /^\d{6}$/);
});
test("email is checked and lowercased", () => {
  assert.equal(normEmail("  Maya@Kent.EDU "), "maya@kent.edu");
  assert.throws(() => normEmail("nope"), /valid email/);
});
test("bearer needs a 64-char hex token", () => {
  const r = (v) => ({ headers: { get: () => v } });
  assert.equal(bearer(r("Bearer " + "a".repeat(64))), "a".repeat(64));
  assert.equal(bearer(r("Bearer short")), "");
  assert.equal(bearer(r(null)), "");
});
test("Apple token: accepts a valid one", async () => {
  const { priv, jwks } = await keypair();
  const r = await verifyAppleToken(await token(priv, base), { aud: "com.example.app", jwks });
  assert.deepEqual(r, { sub: "001.abc", email: "maya@kent.edu" });
});
test("Apple token: rejects wrong audience, issuer, expiry, key and algorithm", async () => {
  const { priv, jwks } = await keypair();
  const other = await keypair();
  const opts = { aud: "com.example.app", jwks };
  await assert.rejects(verifyAppleToken(await token(priv, { ...base, aud: "com.evil" }), opts), /failed/);
  await assert.rejects(verifyAppleToken(await token(priv, { ...base, iss: "https://evil.com" }), opts), /failed/);
  await assert.rejects(verifyAppleToken(await token(priv, { ...base, exp: 1 }), opts), /failed/);
  await assert.rejects(verifyAppleToken(await token(other.priv, base), opts), /failed/);
  await assert.rejects(verifyAppleToken(await token(priv, base, { alg: "none", kid: "k1" }), opts), /failed/);
  await assert.rejects(verifyAppleToken("garbage", opts), /failed/);
});

test("LeaseEscape landlord email stays unsent until its own sender is set", async () => {
  const { sendLandlord, leMailReady } = await import("../worker/sublease.mjs");
  const sent = [];
  const h = { mail: async (m) => (sent.push(m), true) };
  const DB = { prepare: () => ({ bind() { return this; }, first: async () => ({ v: "k" }), run: async () => ({}) }) };
  const f = { brand: "le", listing_id: "abc123abc123", landlord_email: "office@example.com" };
  const listing = { owner_email: "s@school.edu", data_json: JSON.stringify({ ownerName: "Maya Lee", area: "The Quarters" }) };
  assert.equal(await sendLandlord({ ADMIN_TOKEN: "t" }, h, f, listing, 0), false);
  assert.equal(sent.length, 0);
  const env = { DB, ADMIN_TOKEN: "t", LE_MAIL_FROM: "hello@example.com", LE_SITE: "https://example.com" };
  assert.ok(leMailReady(env));
  assert.equal(await sendLandlord(env, h, f, listing, 0), true);
  assert.equal(sent[0].from, "hello@example.com");
  assert.equal(sent[0].replyTo, "s@school.edu");
  assert.ok(!/astropro/i.test(JSON.stringify(sent[0])));
});

test("the AI can read a screenshot of a post, and only returns listing fields", async () => {
  const { readPost } = await import("../worker/market.mjs");
  const real = globalThis.fetch; let sent;
  globalThis.fetch = async (_u, o) => { sent = JSON.parse(o.body); return new Response(JSON.stringify({ content: [{ text: '{"title":"Room near campus, call 555-123-4567","rent":650,"bedrooms":1}' }] })); };
  try {
    const f = await readPost({ ANTHROPIC_API_KEY: "test" }, "", "data:image/jpeg;base64,AAAA");
    assert.equal(sent.messages[0].content[0].type, "image");
    assert.equal(f.rent, 650);
    assert.ok(!f.title.includes("555"));
    await assert.rejects(readPost({ ANTHROPIC_API_KEY: "test" }, "", "data:text/html;base64,AAAA"));
  } finally { globalThis.fetch = real; }
});
