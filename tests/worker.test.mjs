import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { randomUUID, createHash } from "node:crypto";
import { customMarketPage, customMarketFiles, handleSublease } from "../worker/sublease.mjs";
import { validateSubmission, notifyPartnerCampaign, notifySubmission, buildRawEmail } from "../worker/index.mjs";
let mf, db;
const token = "local-test-only-secret-".repeat(3);
const origin = "https://local.test";
const body = (type = "mentee", extra = {}) => ({
  requestId: randomUUID(),
  type,
  name: "Synthetic local test",
  email: randomUUID() + "@example.com",
  field: "Engineering",
  consent: true,
  ...extra,
});
const send = (input, headers = {}) =>
  mf.dispatchFetch(origin + "/studentresourcecenter/api/submissions", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.42",
      ...headers,
    },
    body: JSON.stringify(input),
  });
before(async () => {
  mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: [
        { type: "ESModule", path: "worker/index.mjs" },
        { type: "ESModule", path: "worker/market-links.mjs" },
        { type: "ESModule", path: "worker/sublease-redirects.mjs" },
        { type: "ESModule", path: "worker/sublease.mjs" },
        { type: "ESModule", path: "worker/team.mjs" },
        { type: "ESModule", path: "worker/market.mjs" },
        { type: "ESModule", path: "worker/esc.mjs" },
        { type: "ESModule", path: "worker/app.mjs" },
        { type: "ESModule", path: "src/client/war-room-data.js" },
        { type: "ESModule", path: "src/data/sublease-extra.mjs" },
      ],
      modulesRoot: process.cwd(),
      compatibilityDate: "2026-10-01",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: ["DB"],
      bindings: { ADMIN_TOKEN: token, RC_WEBHOOK_AUTH: "Bearer test-hook-secret", REVIEW_EMAIL: "reviewer@example.com", REVIEW_CODE: "424242" },
    }),
  );
  db = await mf.getD1Database("DB");
  for (const file of [
    "migrations/0001_resource_center.sql",
    "migrations/0002_partner_campaign_type.sql",
    "migrations/0003_scholarship_interest_type.sql",
    "migrations/0004_sublease_war_room.sql",
    "migrations/0005_sublease_payments.sql",
    "migrations/0006_sublease_views.sql",
    "migrations/0007_sublease_credits.sql",
    "migrations/0008_sublease_pay_code.sql",
    "migrations/0009_sublease_events.sql",
    "migrations/0010_sublease_intents.sql",
    "migrations/0011_sublease_secret.sql",
    "migrations/0012_sublease_engagement.sql",
    "migrations/0013_sublease_landlord.sql",
    "migrations/0014_sublease_outcomes.sql",
    "migrations/0015_scheduled_mail.sql",
    "migrations/0016_sublease_progress.sql",
    "migrations/0019_app_accounts.sql",
    "migrations/0020_free_tier.sql",
    "migrations/0024_community.sql",
    "migrations/0025_community_team_posts.sql",
    "migrations/0027_watch.sql",
    "migrations/0028_weekly.sql",
    "migrations/0029_autopilot.sql",
    "migrations/0017_sublease_boost.sql",
    "migrations/0044_boost_pages.sql",
    "migrations/0045_market_posts.sql",
    "migrations/0043_sublease_picks.sql",
    "migrations/0045_market_posts.sql",
    "migrations/0046_sublease_accounts.sql",
  ]) {
    const schema = await readFile(file, "utf8");
    await db.batch(
      schema
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((sql) => db.prepare(sql)),
    );
  }
});
after(async () => {
  await mf?.dispose();
});
test("server validation rejects missing consent, invalid types, and unsafe URLs", () => {
  assert.throws(() => validateSubmission(body("mentee", { consent: false })));
  assert.throws(() => validateSubmission(body(["mentee"])));
  assert.throws(() =>
    validateSubmission(
      body("listing", {
        organization: "Test",
        listingType: "Scholarship",
        title: "Test",
        description: "Test",
        url: "javascript:alert(1)",
      }),
    ),
  );
  assert.throws(() =>
    validateSubmission(body("mentee", { graduationYear: "abcd" })),
  );
});
test("all five forms persist only validated fields and return receipts", async () => {
  for (const [type, extra] of [
    ["mentee", {}],
    ["mentor", { availability: "One hour per month" }],
    [
      "listing",
      {
        organization: "Synthetic organization",
        listingType: "Scholarship",
        title: "Synthetic opportunity",
        description: "Test only",
        url: "https://example.com/test",
      },
    ],
    ["data-request", { requestType: "Access my information" }],
    ["unsubscribe", {}],
    ["scholarship-interest", { helpWith: "All of the above" }],
  ]) {
    const payload = body(type, { ...extra, unexpected: "must not persist" });
    const r = await send(payload);
    assert.equal(r.status, 201);
    const result = await r.json();
    assert.equal(result.receipt, payload.requestId);
    const row = await db
      .prepare("SELECT * FROM submissions WHERE id=?")
      .bind(payload.requestId)
      .first();
    assert.equal(row.type, type);
    assert.equal(JSON.parse(row.payload_json).unexpected, undefined);
    assert.equal(row.consent_version, "2026-10-31");
  }
});
test("short market links redirect to the market page and keep tracking parameters", async () => {
  const r = await mf.dispatchFetch(origin + "/go/ames?utm_source=facebook", { redirect: "manual" });
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get("location"));
  assert.equal(loc.pathname, "/housing-ames-ia.html");
  assert.equal(loc.search, "?utm_source=facebook");
  const missing = await mf.dispatchFetch(origin + "/go/not-a-market", { redirect: "manual" });
  assert.notEqual(missing.status, 302);
});
test("scholarship help sign-ups validate their choice and keep a valid email", () => {
  const ok = { requestId: randomUUID(), type: "scholarship-interest", email: "Student@Example.com", helpWith: "Keeping track of deadlines", consent: true };
  assert.equal(validateSubmission(ok).payload.email, "student@example.com");
  assert.throws(() => validateSubmission({ ...ok, helpWith: "anything else" }));
  assert.throws(() => validateSubmission({ ...ok, email: "not-an-email" }));
});
test("partner campaign orders validate the market, order reference, and flyer choice", async () => {
  const partnerBody = (extra = {}) => ({
    requestId: randomUUID(),
    type: "partner-campaign",
    market: "housing-brenham",
    marketName: "Blinn College — Brenham, TX",
    orderRef: "AP-AB12CD",
    contactName: "Test Partner",
    email: randomUUID() + "@example.com",
    subject: "New leasing special",
    instructions: "Please mention our move-in special.",
    wantsFlyerDesigned: "yes",
    consent: true,
    ...extra,
  });
  assert.throws(() =>
    validateSubmission(partnerBody({ market: "not-a-market" })),
  );
  assert.throws(() =>
    validateSubmission(partnerBody({ orderRef: "not-valid" })),
  );
  assert.throws(() =>
    validateSubmission(partnerBody({ wantsFlyerDesigned: "" })),
  );
  const r = await send(partnerBody());
  assert.equal(r.status, 201);
  const flyerPayload = partnerBody({
    wantsFlyerDesigned: "",
    flyerName: "flyer.png",
    flyerMime: "image/png",
    flyerBase64: Buffer.from("fake-image-bytes").toString("base64"),
  });
  const flyerResult = await send(flyerPayload);
  assert.equal(flyerResult.status, 201);
  const row = await db
    .prepare("SELECT payload_json FROM submissions WHERE id=?")
    .bind(flyerPayload.requestId)
    .first();
  assert.equal(JSON.parse(row.payload_json).flyerName, "flyer.png");
});
test("identical retries and simultaneous submits produce one stored receipt", async () => {
  const payload = body();
  const responses = await Promise.all([
    send(payload),
    send(payload),
    send(payload),
  ]);
  for (const r of responses) {
    assert.ok([200, 201].includes(r.status));
    assert.equal((await r.json()).receipt, payload.requestId);
  }
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM submissions WHERE id=?")
    .bind(payload.requestId)
    .first();
  assert.equal(row.n, 1);
  const conflict = await send({ ...payload, field: "Different details" });
  assert.equal(conflict.status, 409);
});
test("cross-origin, malformed, oversized, spam, and invalid requests cannot create records", async () => {
  assert.equal(
    (await send(body(), { Origin: "https://hostile.test" })).status,
    403,
  );
  assert.equal(
    (await send(body("mentee", { website: "spam.example" }))).status,
    400,
  );
  assert.equal((await send(body("mentee", { consent: false }))).status, 400);
  assert.equal(
    (await send(body(), { "Idempotency-Key": randomUUID() })).status,
    400,
  );
  let r;
  for (let attempt = 0; attempt < 3 && !r; attempt++)
    try {
      r = await mf.dispatchFetch(origin + "/api/submissions", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: "x".repeat(2600000),
      });
    } catch (err) {
      if (attempt === 2) throw err; // large local uploads can reset the connection
    }
  assert.equal(r.status, 413);
});
test("private inbox denies unauthenticated reads and supports reviewed status", async () => {
  assert.equal(
    (await mf.dispatchFetch(origin + "/api/admin/submissions")).status,
    401,
  );
  assert.equal(
    (
      await mf.dispatchFetch(origin + "/api/admin/submissions", {
        headers: { Authorization: "Bearer wrong" },
      })
    ).status,
    401,
  );
  const headers = { Authorization: "Bearer " + token };
  const r = await mf.dispatchFetch(origin + "/api/admin/submissions", {
    headers,
  });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const result = await r.json();
  assert.ok(result.items.length >= 6);
  const id = result.items[0].id;
  const changed = await mf.dispatchFetch(
    origin + "/api/admin/submissions/" + id,
    {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "reviewed" }),
    },
  );
  assert.equal(changed.status, 200);
  assert.equal(
    (
      await db
        .prepare("SELECT status FROM submissions WHERE id=?")
        .bind(id)
        .first()
    ).status,
    "reviewed",
  );
});
test("unsubscribe persists a private normalized do-not-contact preference", async () => {
  const payload = body("unsubscribe", { email: "PREFERENCE-TEST@EXAMPLE.COM" });
  assert.equal((await send(payload)).status, 201);
  const row = await db
    .prepare("SELECT * FROM communication_preferences WHERE email=?")
    .bind("preference-test@example.com")
    .first();
  assert.equal(row.do_not_contact, 1);
  assert.equal(row.email_hash.length, 64);
});
test("per-email limits are enforced server-side while retries remain safe", async () => {
  const email = "limit-test@example.com";
  let first;
  for (let i = 0; i < 8; i++) {
    const p = body("mentee", { email });
    if (i === 0) first = p;
    assert.equal((await send(p)).status, 201);
  }
  assert.equal((await send(body("mentee", { email }))).status, 429);
  assert.equal((await send(first)).status, 200);
});
test("retention cleanup expires old form data and rate buckets, preserving communication choices", async () => {
  const old = body();
  await send(old);
  await db
    .prepare(
      "UPDATE submissions SET created_at='2020-01-01T00:00:00.000Z' WHERE id=?",
    )
    .bind(old.requestId)
    .run();
  await db
    .prepare("INSERT INTO rate_limits(key,hits,expires_at) VALUES(?,1,1)")
    .bind("expired-test")
    .run();
  const schema = await import("../worker/index.mjs");
  await schema.default.scheduled({}, { DB: db });
  assert.equal(
    await db
      .prepare("SELECT id FROM submissions WHERE id=?")
      .bind(old.requestId)
      .first(),
    null,
  );
  assert.equal(
    await db
      .prepare("SELECT key FROM rate_limits WHERE key=?")
      .bind("expired-test")
      .first(),
    null,
  );
  assert.ok(
    await db
      .prepare("SELECT email FROM communication_preferences WHERE email=?")
      .bind("preference-test@example.com")
      .first(),
  );
});
test("security headers and method restrictions apply to API responses", async () => {
  const r = await mf.dispatchFetch(origin + "/api/submissions");
  assert.equal(r.status, 405);
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(
    r.headers.get("content-security-policy").includes("script-src 'self'"),
  );
  assert.equal(
    r.headers
      .get("content-security-policy")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("form-action ")),
    "form-action 'self' https://www.google.com",
    "campus searches can submit directly to Google while forms stay limited to known destinations",
  );
  assert.equal(
    (
      await mf.dispatchFetch(origin + "/studentresourcecenter", {
        redirect: "manual",
      })
    ).status,
    308,
  );
});
test("unavailable storage returns an error without a success receipt", async () => {
  const worker = (await import("../worker/index.mjs")).default;
  const r = await worker.fetch(
    new Request(origin + "/api/submissions", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body()),
    }),
    {},
  );
  assert.equal(r.status, 503);
  assert.equal((await r.json()).receipt, undefined);
});
test("private pagination keeps every record and rejects malformed cursors", async () => {
  const time = "2026-10-31T12:00:00.000Z";
  await db.batch(
    Array.from({ length: 55 }, () =>
      db
        .prepare(
          "INSERT INTO submissions (id,type,payload_json,payload_hash,consent_version,status,created_at,updated_at) VALUES (?,'mentee','{}','test','test','new',?,?)",
        )
        .bind(randomUUID(), time, time),
    ),
  );
  const headers = { Authorization: "Bearer " + token };
  let cursor,
    ids = [];
  do {
    const r = await mf.dispatchFetch(
      origin +
        "/api/admin/submissions" +
        (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      { headers },
    );
    assert.equal(r.status, 200);
    const j = await r.json();
    ids.push(...j.items.map((x) => x.id));
    cursor = j.nextCursor;
  } while (cursor);
  const count = await db
    .prepare("SELECT COUNT(*) as n FROM submissions")
    .first();
  assert.equal(ids.length, count.n);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(
    (
      await mf.dispatchFetch(origin + "/api/admin/submissions?cursor=invalid", {
        headers,
      })
    ).status,
    400,
  );
});
test("mounted asset lookup stays scoped and serves a real 404", async () => {
  const worker = (await import("../worker/index.mjs")).default;
  const paths = [];
  const env = {
    ASSETS: {
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        paths.push(path);
        if (path === "/index.html" || path === "/404.html")
          return new Response("<!doctype html><title>Fixture</title>", {
            headers: { "Content-Type": "text/html" },
          });
        return new Response("missing", { status: 404 });
      },
    },
  };
  const home = await worker.fetch(
    new Request("https://astroprostudentresourcecenter.com/studentresourcecenter/"),
    env,
  );
  assert.equal(home.status, 200);
  assert.equal(paths[0], "/index.html");
  const missing = await worker.fetch(
    new Request("https://astroprostudentresourcecenter.com/studentresourcecenter/not-found"),
    env,
  );
  assert.equal(missing.status, 404);
  assert.equal(paths.at(-1), "/404.html");
  assert.equal(
    (
      await worker.fetch(
        new Request("https://astroprostudentresourcecenter.com/unrelated-path"),
        env,
      )
    ).status,
    404,
  );
});

test("JSON primitives, malformed field shapes, and invalid media types return client errors", async () => {
  const before = await db
    .prepare("SELECT COUNT(*) AS n FROM submissions")
    .first();
  for (const value of [null, [], true, 42, "text", [body()]])
    assert.equal((await send(value)).status, 400);
  const invalid = body("mentee", { requestId: [randomUUID()] });
  assert.throws(() => validateSubmission(invalid), /identifier is invalid/);
  assert.equal((await send(invalid)).status, 400);
  assert.equal(
    (await send(body(), { "Content-Type": "application/jsonp" })).status,
    415,
  );
  const patch = await mf.dispatchFetch(
    origin + "/api/admin/submissions/" + randomUUID(),
    {
      method: "PATCH",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: "null",
    },
  );
  assert.equal(patch.status, 400);
  assert.equal(
    (await db.prepare("SELECT COUNT(*) AS n FROM submissions").first()).n,
    before.n,
  );
  const payload = body("mentee", { requestId: randomUUID().toUpperCase() });
  assert.equal(
    (await send(payload, { "Idempotency-Key": payload.requestId })).status,
    201,
  );
});

test("conflicting unsubscribe retries only save the winning request’s preference", async () => {
  const requestId = randomUUID();
  const candidates = ["race-a", "race-b"].map((name) =>
    body("unsubscribe", {
      requestId,
      email: `${name}-${requestId}@example.com`,
    }),
  );
  const responses = await Promise.all(candidates.map((input) => send(input)));
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  const winner = candidates[responses.findIndex((r) => r.status === 201)].email;
  const { results } = await db
    .prepare("SELECT email FROM communication_preferences WHERE email IN (?,?)")
    .bind(...candidates.map((p) => p.email))
    .all();
  assert.deepEqual(
    results.map((p) => p.email),
    [winner],
  );
});

test("private filters combine status and type and reject unknown options", async () => {
  const id = randomUUID(),
    time = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO submissions (id,type,payload_json,payload_hash,consent_version,status,created_at,updated_at) VALUES (?,'mentor','{}','test','test','resolved',?,?)",
    )
    .bind(id, time, time)
    .run();
  const headers = { Authorization: "Bearer " + token };
  const r = await mf.dispatchFetch(
    origin + "/api/admin/submissions?type=mentor&status=resolved",
    { headers },
  );
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.deepEqual(
    data.items.map((item) => item.id),
    [id],
  );
  for (const query of [
    "status=unknown",
    "type=__proto__",
    "status=new%27%20OR%201=1",
  ])
    assert.equal(
      (
        await mf.dispatchFetch(origin + "/api/admin/submissions?" + query, {
          headers,
        })
      ).status,
      400,
    );
  for (const value of [
    ["not-a-date", id],
    [time, [id]],
    [time, "invalid-id"],
  ]) {
    const cursor = Buffer.from(JSON.stringify(value)).toString("base64url");
    assert.equal(
      (
        await mf.dispatchFetch(
          origin + "/api/admin/submissions?cursor=" + cursor,
          { headers },
        )
      ).status,
      400,
    );
  }
});

test("private preferences paginate past 500 entries without omissions at tied timestamps", async () => {
  const time = "2026-11-01T00:00:00.000Z";
  const fixtures = Array.from({ length: 505 }, (_, i) => {
    const email = `preference-pagination-${i}@example.com`;
    return db
      .prepare(
        "INSERT INTO communication_preferences(email_hash,email,do_not_contact,created_at,updated_at) VALUES(?,?,1,?,?)",
      )
      .bind(
        createHash("sha256").update(email).digest("hex"),
        email,
        time,
        time,
      );
  });
  // Keep setup batches modest; the assertion still exercises more than 500 records.
  for (let offset = 0; offset < fixtures.length; offset += 50)
    await db.batch(fixtures.slice(offset, offset + 50));
  assert.equal(
    (await mf.dispatchFetch(origin + "/api/admin/preferences")).status,
    401,
  );
  const headers = { Authorization: "Bearer " + token };
  const emails = [];
  let cursor;
  do {
    const r = await mf.dispatchFetch(
      origin + "/api/admin/preferences" + (cursor ? "?cursor=" + cursor : ""),
      { headers },
    );
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    const data = await r.json();
    assert.ok(data.items.length <= 50);
    assert.ok(data.items.every((item) => item.email_hash === undefined));
    emails.push(...data.items.map((item) => item.email));
    cursor = data.nextCursor;
  } while (cursor);
  const count = await db
    .prepare("SELECT COUNT(*) AS n FROM communication_preferences")
    .first();
  assert.equal(emails.length, count.n);
  assert.equal(new Set(emails).size, count.n);
  assert.equal(
    (
      await mf.dispatchFetch(origin + "/api/admin/preferences?cursor=invalid", {
        headers,
      })
    ).status,
    400,
  );
});

test("health reports real storage readiness without exposing private details", async () => {
  const ready = await mf.dispatchFetch(origin + "/api/health");
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), {
    ok: true,
    storageConfigured: true,
    service: "astropro-student-resource-center",
  });
  const worker = (await import("../worker/index.mjs")).default;
  for (const env of [
    {},
    {
      DB: {
        prepare() {
          throw Error("private failure details");
        },
      },
    },
  ]) {
    const response = await worker.fetch(
      new Request(origin + "/api/health"),
      env,
    );
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).ok, false);
  }
});
test("partner campaign orders email the staff inbox with escaped details", async () => {
  const sent = [];
  const env = { EMAIL: { send: async (m) => sent.push(m) } };
  await notifyPartnerCampaign(env, {
    payload: {
      orderRef: "ASRC-TEST",
      marketName: "Test Market",
      contactName: "<b>Pat</b>",
      email: "pat@example.com",
      phone: "",
      subject: "Hello",
      url: "https://example.com",
      wantsFlyerDesigned: "yes",
      instructions: "Line one\nLine two",
    },
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "leasesolutions3@gmail.com");
  assert.match(sent[0].from, /@astroprostudentresourcecenter\.com$/);
  const raw = buildRawEmail(sent[0]);
  assert.match(raw, /^From: AstroPro Resource Center <orders@/);
  assert.match(raw, /\r\nTo: leasesolutions3@gmail\.com\r\n/);
  assert.match(raw, /Reply-To: pat@example\.com/);
  assert.match(raw, /multipart\/alternative/);
  assert.match(sent[0].html, /&lt;b&gt;Pat&lt;\/b&gt;/);
  assert.match(sent[0].subject, /ASRC-TEST/);
  await notifyPartnerCampaign(
    { EMAIL: { send: async () => { throw new Error("down"); } } },
    { payload: { orderRef: "x", marketName: "x", contactName: "x", email: "x", subject: "x", instructions: "x" } },
  );
});

test("student form submissions email the staff inbox", async () => {
  const sent = [];
  const env = { EMAIL: { send: async (m) => sent.push(m) } };
  await notifySubmission(env, {
    type: "mentee",
    payload: { name: "A <i>Student</i>", email: "s@example.com", field: "Engineering", flyerBase64: "SECRET" },
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "leasesolutions3@gmail.com");
  assert.match(sent[0].subject, /Mentee request/);
  assert.match(sent[0].html, /&lt;i&gt;Student/);
  assert.doesNotMatch(sent[0].html + sent[0].text, /SECRET/);
});

test("sublease war room: listing lifecycle, payment gate, leads and owner dashboard", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const api = (path, init = {}) =>
    mf.dispatchFetch(origin + "/api/sublease" + path, {
      ...init,
      headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.77", ...(init.headers || {}) },
    });
  const created = await api("/listings", {
    method: "POST",
    body: JSON.stringify({
      market: "housing-madison", marketName: "Madison, WI", school: "UW", area: "Near campus",
      title: "Summer sublease", description: "A sunny two bedroom close to campus.",
      ownerName: "Sam", ownerEmail: "sam@example.com", permission: "approved", type: "sublease",
      furnished: "yes", utilities: "some", startDate: "2027-05-15", endDate: "2027-08-15",
      rent: 900, bedrooms: 2, bathrooms: 1, photos: [photo], consent: true,
    }),
  });
  assert.equal(created.status, 201);
  const { id, manageToken } = await created.json();
  // not public until it is paid for
  assert.equal((await api("/listings/" + id)).status, 404);
  assert.equal((await (await api("/listings")).json()).items.length, 0);
  const lead = { listingId: id, name: "Ana", email: "ana@example.com", message: "Can I tour Friday?" };
  // admin activation requires the private key
  assert.equal((await api("/../api/admin/sublease/activate".replace("/../api", ""), { method: "POST", body: JSON.stringify({ id }) })).status, 404);
  const noKey = await mf.dispatchFetch(origin + "/api/admin/sublease/activate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
  assert.equal(noKey.status, 401);
  const act = await mf.dispatchFetch(origin + "/api/admin/sublease/activate", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ id }) });
  assert.equal((await act.json()).ok, true);
  assert.equal((await (await api("/listings")).json()).items.length, 1);
  // a school we did not list becomes a market once its listing is live
  assert.deepEqual((await (await api("/markets")).json()).items, []);
  const custom = await api("/listings", {
    method: "POST",
    body: JSON.stringify({
      market: "c-boise-state-university", marketName: "Boise State University, Boise, ID", school: "Boise State", area: "Near campus",
      title: "Fall sublease", description: "A bright studio close to campus.",
      ownerName: "Kai", ownerEmail: "kai@example.com", permission: "approved", type: "sublease",
      furnished: "yes", utilities: "some", startDate: "2027-05-15", endDate: "2027-08-15",
      rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true,
    }),
  });
  assert.equal(custom.status, 201);
  assert.deepEqual((await (await api("/markets")).json()).items, []);
  const customId = (await custom.json()).id;
  await mf.dispatchFetch(origin + "/api/admin/sublease/activate", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ id: customId }) });
  const mk = (await (await api("/markets")).json()).items;
  assert.equal(mk.length, 1);
  assert.equal(mk[0].id, "c-boise-state-university");
  assert.equal(mk[0].name, "Boise State University, Boise, ID");
  // the school gets a full housing page
  const tpl = '<h1>TPL_PLACE</h1><p>near TPL_SCHOOL</p><div data-sl-market="c-tplmarket"></div><a href="market-template.html?school=TPL_SCHOOL">x</a>';
  const html = await customMarketPage({ DB: db }, "boise-state-university", tpl);
  assert.match(html, /<h1>Boise State University, Boise, ID<\/h1>/);
  assert.match(html, /near Boise State/);
  assert.match(html, /data-sl-market="c-boise-state-university"/);
  assert.match(html, /housing-boise-state-university\.html\?school=Boise%20State/);
  assert.doesNotMatch(html, /TPL_/);
  assert.equal(await customMarketPage({ DB: db }, "nowhere-at-all", tpl), null);
  const pub = await (await api("/listings/" + id)).json();
  assert.equal(pub.listing.rent, 900);
  assert.equal(JSON.stringify(pub).includes("sam@example.com"), false);
  assert.equal((await api("/photo/" + id + "/0")).status, 200);
  assert.equal((await api("/leads", { method: "POST", body: JSON.stringify(lead) })).status, 201);
  // a spoofed PayPal notification is ignored when PayPal can't verify it
  const spoof = await mf.dispatchFetch(origin + "/api/sublease/paypal-ipn", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "payment_status=Completed&item_number=" + id + "&txn_id=FAKE1&mc_gross=39&mc_currency=USD" });
  assert.equal(spoof.status, 200);
  assert.equal((await db.prepare("SELECT paid_at FROM sublease_listings WHERE id=?").bind(id).first()).paid_at !== null, true); // paid only by the admin activation above
  await api("/leads", { method: "POST", body: JSON.stringify({ ...lead, message: "Please wire the deposit, I am out of the country" }) });
  // owner dashboard needs the private token
  assert.equal((await api("/manage/" + id)).status, 404);
  const dash = await (await api("/manage/" + id, { headers: { "x-manage-token": manageToken } })).json();
  assert.equal(dash.leads.length, 2);
  assert.equal(dash.leads.filter((l) => l.flagged).length, 1);
  assert.equal(dash.ownerName, "Sam");
  assert.ok(dash.views >= 1);
  const filled = await api("/manage/" + id, { method: "POST", headers: { "x-manage-token": manageToken }, body: JSON.stringify({ status: "filled" }) });
  assert.equal(filled.status, 200);
});

test("sublease war room: pay first, then the form redeems the payment once", async () => {
  const api = (path, init = {}) =>
    mf.dispatchFetch(origin + "/api/sublease" + path, {
      ...init,
      headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.88", ...(init.headers || {}) },
    });
  const body = (extra) => JSON.stringify({
    market: "housing-madison", marketName: "Madison, WI", school: "UW", area: "Near campus",
    title: "Paid first", description: "A sunny two bedroom close to campus.",
    ownerName: "Pat", ownerEmail: "pat@example.com", permission: "approved", type: "sublease",
    furnished: "yes", utilities: "some", startDate: "2027-05-15", endDate: "2027-08-15",
    rent: 800, bedrooms: 1, bathrooms: 1, photos: ["data:image/jpeg;base64," + "A".repeat(200)], consent: true, ...extra,
  });
  const code = "paycode12345";
  assert.deepEqual(await (await api("/credit/" + code)).json(), { paid: false, used: false });
  // submitted before PayPal has confirmed: saved, not live, then the payment finds it by code
  const early = await api("/listings", { method: "POST", body: body({ payCode: "earlycode123" }) });
  assert.equal(early.status, 201);
  const earlyOut = await early.json();
  assert.equal(earlyOut.live, false);
  assert.equal((await api("/listings/" + earlyOut.id)).status, 404);
  assert.equal((await api("/listings", { method: "POST", body: body({ payCode: "earlycode123" }) })).status, 409);
  await db.prepare("INSERT INTO sublease_credits (code,txn_id,paid_at) VALUES (?,?,?)").bind(code, "TXNPAYFIRST", new Date().toISOString()).run();
  assert.deepEqual(await (await api("/credit/" + code)).json(), { paid: true, used: false });
  const ok = await api("/listings", { method: "POST", body: body({ payCode: code }) });
  assert.equal(ok.status, 201);
  const { id } = await ok.json();
  assert.equal((await api("/listings/" + id)).status, 200); // live immediately
  assert.equal((await api("/listings", { method: "POST", body: body({ payCode: code }) })).status, 409); // already used
  assert.deepEqual(await (await api("/credit/" + code)).json(), { paid: true, used: true });
});

test("sublease funnel events count anonymously and reject unknown names", async () => {
  const post = (name) =>
    mf.dispatchFetch(origin + "/api/sublease/event", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
  assert.equal((await post("view")).status, 200);
  assert.equal((await post("view")).status, 200);
  assert.equal((await post("evil")).status, 400);
  const row = await db.prepare("SELECT n FROM sublease_events WHERE name='view'").first();
  assert.equal(row.n, 2);
});

test("sublease owner can delete a listing with its photos and messages", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const hdr = { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.88" };
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: hdr, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Delete me", description: "A place that will be deleted soon.",
    ownerName: "Sam", ownerEmail: "sam@example.com", permission: "pending", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id, manageToken } = await made.json();
  const bad = await mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: { ...hdr, "x-manage-token": "x".repeat(48) }, body: JSON.stringify({ action: "delete" }) });
  assert.equal(bad.status, 404);
  const ok = await mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: { ...hdr, "x-manage-token": manageToken }, body: JSON.stringify({ action: "delete" }) });
  assert.equal((await ok.json()).deleted, true);
  assert.equal((await db.prepare("SELECT COUNT(*) c FROM sublease_photos WHERE listing_id=?").bind(id).first()).c, 0);
  assert.equal((await mf.dispatchFetch(origin + "/api/sublease/listings/" + id)).status, 404);
});

test("sublease war room: checkout email capture, sign-in links and follow-up jobs", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const api = (path, init = {}) =>
    mf.dispatchFetch(origin + "/api/sublease" + path, {
      ...init,
      headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.91", ...(init.headers || {}) },
    });
  // checkout needs a valid email and code
  assert.equal((await api("/intent", { method: "POST", body: JSON.stringify({ code: "abcdefghij12", email: "nope" }) })).status, 400);
  assert.equal((await api("/intent", { method: "POST", body: JSON.stringify({ code: "abcdefghij12", email: "Pat@Example.com" }) })).status, 200);
  const row = await db.prepare("SELECT email FROM sublease_intents WHERE code=?").bind("abcdefghij12").first();
  assert.equal(row.email, "pat@example.com");
  // sign-in never reveals whether an email exists
  const unknown = await api("/signin", { method: "POST", body: JSON.stringify({ email: "nobody@example.com" }) });
  assert.equal(unknown.status, 200);
  assert.equal((await unknown.json()).ok, true);
  assert.equal((await api("/signin", { method: "POST", body: JSON.stringify({ email: "bad" }) })).status, 400);
  // a real listing: signing in issues a new private key and retires the old one
  const created = await api("/listings", {
    method: "POST",
    body: JSON.stringify({
      market: "housing-madison", marketName: "Madison, WI", school: "UW", area: "Near campus",
      title: "Sign-in test", description: "A sunny two bedroom close to campus.",
      ownerName: "Sam", ownerEmail: "sam-signin@example.com", permission: "approved", type: "sublease",
      furnished: "yes", utilities: "some", startDate: "2027-05-15", endDate: "2027-08-15",
      rent: 900, bedrooms: 2, bathrooms: 1, photos: [photo], consent: true,
    }),
  });
  assert.equal(created.status, 201);
  const made = await created.json();
  assert.equal(made.emailed, false); // no mail provider in tests
  const before = await db.prepare("SELECT token_hash FROM sublease_listings WHERE id=?").bind(made.id).first();
  assert.equal((await api("/manage/" + made.id, { headers: { "x-manage-token": made.manageToken } })).status, 200);
  assert.equal((await api("/signin", { method: "POST", body: JSON.stringify({ email: "sam-signin@example.com" }) })).status, 200);
  const after = await db.prepare("SELECT token_hash FROM sublease_listings WHERE id=?").bind(made.id).first();
  assert.notEqual(before.token_hash, after.token_hash);
  assert.equal((await api("/manage/" + made.id, { headers: { "x-manage-token": made.manageToken } })).status, 404);
  const dash = await (await api("/manage/" + made.id, { headers: { "x-manage-token": "x".repeat(40) } })).status;
  assert.equal(dash, 404);
  // follow-up job: paid but no form after 20 minutes sends one reminder and alerts the owner
  await db.prepare("INSERT INTO sublease_credits (code,txn_id,paid_at) VALUES (?,?,?)").bind("abcdefghij12", "TXN-INTENT-1", new Date(Date.now() - 30 * 60000).toISOString()).run();
  const alerts = [],
    mails = [];
  const { runSubleaseJobs } = await import("../worker/sublease.mjs");
  await runSubleaseJobs({ DB: db }, { notify: async (s, t) => alerts.push([s, t]), mail: async (m) => (/app access is ready/.test(m.subject) ? true : (mails.push(m), true)) });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, "pat@example.com");
  assert.match(mails[0].html, /sublease-war-room\.html\?code=abcdefghij12#start/);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0][0], /Paid but has not filled out the form/);
  // it does not nag again right away
  await runSubleaseJobs({ DB: db }, { notify: async () => alerts.push(["again"]), mail: async (m) => (mails.push(m), true) });
  assert.equal(mails.length, 1);
});

test("sublease owner unlock link records a payment and emails the student", async () => {
  const { runSubleaseJobs } = await import("../worker/sublease.mjs");
  await db.prepare("INSERT INTO sublease_intents (code,email,created_at) VALUES (?,?,?)").bind("unlockcode12", "stud@example.com", new Date(Date.now() - 60 * 60000).toISOString()).run();
  const alerts = [];
  await runSubleaseJobs({ DB: db }, { notify: async (s, t) => alerts.push([s, t]), mail: async () => true });
  const text = alerts.map((a) => a[1]).join("\n");
  const m = text.match(/owner-unlock\?code=unlockcode12&t=([0-9a-f]+)/);
  assert.ok(m, "stalled alert carries an unlock link");
  const bad = await mf.dispatchFetch(origin + "/api/sublease/owner-unlock?code=unlockcode12&t=" + "0".repeat(32));
  assert.equal(bad.status, 403);
  assert.equal(await db.prepare("SELECT 1 x FROM sublease_credits WHERE code=?").bind("unlockcode12").first(), null);
  const look = await mf.dispatchFetch(origin + "/api/sublease/owner-unlock?code=unlockcode12&t=" + m[1]);
  assert.match(await look.text(), /Yes, I was paid/);
  assert.equal(await db.prepare("SELECT 1 x FROM sublease_credits WHERE code=?").bind("unlockcode12").first(), null); // opening the link changes nothing
  const ok = await mf.dispatchFetch(origin + "/api/sublease/owner-unlock?code=unlockcode12&t=" + m[1], { method: "POST" });
  assert.equal(ok.status, 200);
  const credit = await db.prepare("SELECT txn_id FROM sublease_credits WHERE code=?").bind("unlockcode12").first();
  assert.equal(credit.txn_id, "MANUAL-unlockcode12");
});

test("sublease owner can edit listing details but not market or owner", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const hdr = { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.93" };
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: hdr, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Edit me", description: "A place that will be edited soon.",
    ownerName: "Sam", ownerEmail: "sam-edit@example.com", permission: "approved", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id, manageToken } = await made.json();
  const post = (body) => mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: { ...hdr, "x-manage-token": manageToken }, body: JSON.stringify(body) });
  assert.equal((await post({ action: "edit", fields: { endDate: "2027-01-01" } })).status, 400); // move-out before move-in
  const ok = await post({ action: "edit", fields: { endDate: "2027-09-30", rent: 650, market: "housing-evil", ownerEmail: "evil@example.com" } });
  assert.equal(ok.status, 200);
  const row = await db.prepare("SELECT market, owner_email, data_json FROM sublease_listings WHERE id=?").bind(id).first();
  const d = JSON.parse(row.data_json);
  assert.equal(d.endDate, "2027-09-30");
  assert.equal(d.rent, 650);
  assert.equal(row.market, "housing-austin-tx");
  assert.equal(row.owner_email, "sam-edit@example.com");
  assert.equal(d.ownerEmail, "sam-edit@example.com");
});

test("listing validation keeps incentives and defaults bad values to none", async () => {
  const { validateListing } = await import("../worker/sublease.mjs");
  const base = { market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Nice place", description: "A place that is nice and close to campus.", ownerName: "Sam", ownerEmail: "sam@example.com", permission: "approved", type: "sublease", furnished: "yes", utilities: "some", startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1 };
  const ok = validateListing({ ...base, incentiveFree: "month", incentiveFee: "covered", incentiveOther: "Deposit waived" }, { keepPhotos: true }).data;
  assert.equal(ok.incentiveFree, "month"); assert.equal(ok.incentiveFee, "covered"); assert.equal(ok.incentiveOther, "Deposit waived");
  const bad = validateListing({ ...base, incentiveFree: "ten-years", incentiveFee: "x" }, { keepPhotos: true }).data;
  assert.equal(bad.incentiveFree, "none"); assert.equal(bad.incentiveFee, "none");
  assert.equal(validateListing(base, { keepPhotos: true }).data.incentiveFree, "none");
});

test("market-counts endpoint lists live listing counts per market", async () => {
  const r = await mf.dispatchFetch(origin + "/api/sublease/market-counts");
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(Array.isArray(j.items));
  for (const it of j.items) { assert.equal(typeof it.id, "string"); assert.equal(typeof it.n, "number"); }
});

test("sublease listing pages carry share tags with the listing photo", async () => {
  const { listingSharePage } = await import("../worker/sublease.mjs");
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.94" }, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", school: "UT Austin", area: "West Campus", title: "Share <me>", description: "A bright place close to campus with a balcony.",
    ownerName: "Sam", ownerEmail: "sam-share@example.com", permission: "approved", type: "sublease", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 725, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id } = await made.json();
  await db.prepare("UPDATE sublease_listings SET status='live', expires_at=? WHERE id=?").bind(new Date(Date.now() + 86400000).toISOString(), id).run();
  const tpl = '<head><title>Sublease listing — AstroPro</title><meta name="description" content="x"><link rel="canonical" href="https://x/y"><meta property="og:title" content="Sublease listing"><meta property="og:description" content="d"><meta property="og:url" content="u"><meta property="og:image" content="i"></head>';
  const html = await listingSharePage({ DB: db }, id, tpl, "https://site.test");
  assert.match(html, /og:image" content="https:\/\/site\.test\/api\/sublease\/photo\/[a-z0-9]{12}\/0"/);
  assert.match(html, /og:title" content="Share &lt;me&gt; \| \$725\/mo near UT Austin"/);
  assert.equal(await listingSharePage({ DB: db }, "zzzzzzzzzzzz", tpl, "https://site.test"), null);
});

test("sublease engagement: share count, photo replace, one-time renew, nudge, renewal and weekly emails", async () => {
  const { runSubleaseJobs } = await import("../worker/sublease.mjs");
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const hdr = { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.97" };
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: hdr, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Engage me", description: "A place that needs engagement soon.",
    ownerName: "Eve", ownerEmail: "eve-engage@example.com", permission: "approved", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id, manageToken } = await made.json();
  const old = new Date(Date.now() - 8 * 86400000).toISOString();
  const soon = new Date(Date.now() + 3 * 86400000).toISOString();
  await db.prepare("UPDATE sublease_listings SET status='live', paid_at=?, expires_at=? WHERE id=?").bind(old, soon, id).run();
  const post = (body) => mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: { ...hdr, "x-manage-token": manageToken }, body: JSON.stringify(body) });
  await mf.dispatchFetch(origin + "/api/sublease/share", { method: "POST", headers: hdr, body: JSON.stringify({ id }) });
  const dash = await (await mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { headers: { ...hdr, "x-manage-token": manageToken } })).json();
  assert.equal(dash.shares, 1);
  // photos: needs at least one, replaces the set
  assert.equal((await post({ action: "photos", photos: [] })).status, 400);
  assert.equal((await post({ action: "photos", photos: [photo, photo] })).status, 200);
  assert.equal((await db.prepare("SELECT COUNT(*) c FROM sublease_photos WHERE listing_id=?").bind(id).first()).c, 2);
  // follow-up emails go out once each
  const mails = [];
  const h = { notify: async () => {}, mail: async (m) => (mails.push(m), true) };
  await runSubleaseJobs({ DB: db }, h);
  const mine = mails.filter((m) => m.to === "eve-engage@example.com").map((m) => m.subject).filter((x) => !/app access is ready/.test(x));
  assert.equal(mine.length, 3);
  assert.equal(mails.filter((m) => m.to === "eve-engage@example.com" && /app access is ready/.test(m.subject)).length <= 1, true);
  assert.ok(mine.some((s) => /No messages yet/.test(s)) && mine.some((s) => /ends on/.test(s)) && mine.some((s) => /this week/.test(s)));
  await runSubleaseJobs({ DB: db }, h);
  assert.equal(mails.filter((m) => m.to === "eve-engage@example.com" && !/app access is ready/.test(m.subject)).length, 3);
  assert.equal(mails.filter((m) => m.to === "eve-engage@example.com" && /app access is ready/.test(m.subject)).length, 1);
  // renew once
  const r1 = await post({ action: "renew" });
  assert.equal(r1.status, 200);
  assert.equal((await post({ action: "renew" })).status, 400);
  const row = await db.prepare("SELECT expires_at, renewed FROM sublease_listings WHERE id=?").bind(id).first();
  assert.equal(row.renewed, 1);
  assert.ok(new Date(row.expires_at).getTime() > Date.now() + 30 * 86400000);
});

test("sublease landlord accountability: weekly check-ins go to the landlord in the student's name, with a stop link", async () => {
  const { runSubleaseJobs } = await import("../worker/sublease.mjs");
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const hdr = { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.98" };
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: hdr, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "Lofts on 5th", title: "Landlord test", description: "A place that needs a landlord nudge soon.",
    ownerName: "Lena Park", ownerEmail: "lena@example.com", permission: "approved", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id, manageToken } = await made.json();
  await db.prepare("UPDATE sublease_listings SET status='live', paid_at=?, expires_at=? WHERE id=?").bind(new Date().toISOString(), new Date(Date.now() + 40 * 86400000).toISOString(), id).run();
  const post = (body) => mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: { ...hdr, "x-manage-token": manageToken }, body: JSON.stringify(body) });
  assert.equal((await post({ action: "landlord", landlordEmail: "lena@example.com" })).status, 400); // own email
  assert.equal((await post({ action: "landlord", landlordEmail: "nope" })).status, 400);
  assert.equal((await post({ action: "landlord", landlordEmail: "office@lofts.example", landlordName: "Ms. Garcia", property: "Lofts on 5th, unit 4B" })).status, 200);
  const mails = [];
  const h = { notify: async () => {}, mail: async (m) => (mails.push(m), true) };
  await runSubleaseJobs({ DB: db }, h); // first one was not deliverable in tests, so the job sends it
  const ll = mails.filter((m) => m.to === "office@lofts.example");
  assert.equal(ll.length, 1);
  assert.equal(ll[0].replyTo, "lena@example.com");
  assert.match(ll[0].fromName, /Lena Park/);
  assert.match(ll[0].subject, /relet list/);
  assert.match(ll[0].text, /Ms\. Garcia/);
  const stop = ll[0].text.match(/https?:\/\/\S+landlord-stop\?id=\S+/)[0];
  await runSubleaseJobs({ DB: db }, h);
  assert.equal(mails.filter((m) => m.to === "office@lofts.example").length, 1); // not again until next week
  await db.prepare("UPDATE sublease_landlord SET next_at=? WHERE listing_id=?").bind(new Date(Date.now() - 1000).toISOString(), id).run();
  await runSubleaseJobs({ DB: db }, h);
  assert.equal(mails.filter((m) => m.to === "office@lofts.example").length, 2);
  // landlord stop link needs a valid token, and a POST to confirm
  assert.match(await (await mf.dispatchFetch(stop.replace(/^https?:\/\/[^/]+/, origin))).text(), /Stop these weekly emails/);
  assert.match(await (await mf.dispatchFetch(origin + "/api/sublease/landlord-stop?id=" + id + "&t=bad")).text(), /Link not valid/);
  await mf.dispatchFetch(stop.replace(/^https?:\/\/[^/]+/, origin), { method: "POST" });
  await db.prepare("UPDATE sublease_landlord SET next_at=? WHERE listing_id=?").bind(new Date(Date.now() - 1000).toISOString(), id).run();
  await runSubleaseJobs({ DB: db }, h);
  assert.equal(mails.filter((m) => m.to === "office@lofts.example").length, 2);
});

test("sublease outcome: owner records how a filled listing ended, and we are told", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const hdr = { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.99" };
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: hdr, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "The Quad", title: "Outcome test", description: "A place that will be filled very soon.",
    ownerName: "Ola", ownerEmail: "ola@example.com", permission: "approved", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id, manageToken } = await made.json();
  await db.prepare("UPDATE sublease_listings SET status='live', paid_at=?, expires_at=? WHERE id=?").bind(new Date().toISOString(), new Date(Date.now() + 40 * 86400000).toISOString(), id).run();
  const post = (body) => mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: { ...hdr, "x-manage-token": manageToken }, body: JSON.stringify(body) });
  assert.equal((await post({ action: "outcome", foundVia: "astropro" })).status, 400); // not filled yet
  assert.equal((await post({ status: "filled" })).status, 200);
  assert.equal((await post({ action: "outcome", foundVia: "astropro", quote: "Found a tenant in 4 days", shareOk: true })).status, 200);
  const o = await db.prepare("SELECT found_via, quote, share_ok FROM sublease_outcomes WHERE listing_id=?").bind(id).first();
  assert.deepEqual([o.found_via, o.share_ok], ["astropro", 1]);
});

test("sublease progress: ticks save to the account, are cleaned, and come back on load", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const hdr = { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.98" };
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: hdr, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "The Quad", title: "Progress test", description: "A place for the progress test to save ticks.",
    ownerName: "Pat", ownerEmail: "pat@example.com", permission: "approved", type: "sublease", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: [photo], consent: true }) });
  const { id, manageToken } = await made.json();
  const h2 = { ...hdr, "x-manage-token": manageToken };
  const get = async () => (await (await mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { headers: h2 })).json()).progress;
  assert.equal(await get(), null);
  const r = await mf.dispatchFetch(origin + "/api/sublease/manage/" + id, { method: "POST", headers: h2, body: JSON.stringify({ action: "progress", done: ["d1a", "tsh3", "d1a", "BAD ID", 5, "marketplace"] }) });
  assert.equal(r.status, 200);
  assert.deepEqual((await get()).sort(), ["d1a", "marketplace", "tsh3"]);
});

test("sublease war room: the buyer's return from PayPal records the payment without a PayPal notice", async () => {
  const code = "pdtcode12345",
    tx = "PDTTXN0000001";
  const reply = (over = {}) =>
    "SUCCESS\n" + Object.entries({ payment_status: "Completed", receiver_email: "michael.squinn8989%40gmail.com", mc_currency: "USD", mc_gross: "39.00", item_number: code, txn_id: tx, ...over }).map(([k, v]) => k + "=" + v).join("\n");
  let answer = reply(),
    sent = "";
  const notes = [];
  const h = {
    json: (data, status = 200) => Response.json(data, { status }),
    readJson: (r) => r.json(),
    isSameOrigin: () => true,
    quota: async () => true,
    notify: async (subject) => notes.push(subject),
    mail: async () => true,
    fetch: async (_url, init) => ((sent = init.body), new Response(answer)),
  };
  const call = async (env, body = { tx }) =>
    (await handleSublease(new Request(origin + "/api/sublease/paypal-return", { method: "POST", body: JSON.stringify(body) }), env, "/api/sublease/paypal-return", h)).json();
  const credit = () => db.prepare("SELECT txn_id FROM sublease_credits WHERE code=?").bind(code).first();
  assert.deepEqual(await call({ DB: db }), { ok: false, why: "not set up" });
  const env = { DB: db, PAYPAL_PDT_TOKEN: "test-token" };
  for (const bad of ["FAIL\nError: 4003", reply({ mc_gross: "1.00" }), reply({ receiver_email: "someone%40else.com" }), reply({ txn_id: "OTHERTXN00001" })]) {
    answer = bad;
    assert.equal((await call(env)).ok, false);
    assert.equal(await credit(), null);
  }
  answer = reply();
  assert.deepEqual(await call(env), { ok: true });
  assert.match(sent, /cmd=_notify-synch&tx=PDTTXN0000001&at=test-token/);
  assert.equal((await credit()).txn_id, tx);
  await call(env);
  assert.equal(notes.length, 1); // a refresh does not record or alert twice
});

test("sublease owner approval puts an already submitted listing live", async () => {
  const { handleSublease } = await import("../worker/sublease.mjs");
  const made = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.97" }, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Waiting on payment", description: "A place that is waiting for its payment.",
    ownerName: "Lee", ownerEmail: "lee@example.com", permission: "approved", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: ["data:image/jpeg;base64," + "A".repeat(200)], consent: true, payCode: "waitingcode1" }) });
  const { id } = await made.json();
  const row = () => db.prepare("SELECT status, txn_id FROM sublease_listings WHERE id=?").bind(id).first();
  assert.equal((await row()).status, "pending_payment");
  const { runSubleaseJobs } = await import("../worker/sublease.mjs");
  await db.prepare("INSERT INTO sublease_intents (code,email,created_at) VALUES (?,?,?)").bind("linkcode0001", "l@example.com", new Date(Date.now() - 3600000).toISOString()).run();
  const alerts = [];
  await runSubleaseJobs({ DB: db }, { notify: async (s, t) => alerts.push(t), mail: async () => true });
  // same signing key as the alert emails
  const secret = (await db.prepare("SELECT v FROM sublease_secrets WHERE k='owner'").first()).v;
  const { createHmac } = await import("node:crypto");
  const t = createHmac("sha256", secret).update("unlock:waitingcode1").digest("hex").slice(0, 32);
  const url = origin + "/api/sublease/owner-unlock?code=waitingcode1&t=" + t;
  await mf.dispatchFetch(url);
  assert.equal((await row()).status, "pending_payment");
  assert.match(await (await mf.dispatchFetch(url, { method: "POST" })).text(), /Listing is live/);
  assert.deepEqual(await row(), { status: "live", txn_id: "MANUAL-waitingcode1" });
  assert.match(await (await mf.dispatchFetch(url, { method: "POST" })).text(), /Already recorded/);
});

test("app accounts: code sign-in, access, report/block, lockout, delete", async () => {
  const { createHash } = await import("node:crypto");
  const sha = (s) => createHash("sha256").update(s).digest("hex");
  const call = (path, method = "GET", body, tok) => mf.dispatchFetch(origin + "/api/app/" + path, { method, headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.150", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const email = "maya.app@example.com";
  const putCode = (code, tries = 0) => db.prepare("INSERT OR REPLACE INTO app_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,?)").bind(email, sha(email + ":" + code), Date.now() + 600000, tries).run();

  assert.equal((await call("me")).status, 401);
  await putCode("123456");
  assert.equal((await call("auth/verify", "POST", { email, code: "000000" })).status, 400);
  const ok = await call("auth/verify", "POST", { email, code: "123456" });
  assert.equal(ok.status, 200);
  const { token: tok } = await ok.json();
  assert.match(tok, /^[a-f0-9]{64}$/);
  assert.equal((await call("auth/verify", "POST", { email, code: "123456" })).status, 400, "a code works once");

  let me = await (await call("me", "GET", null, tok)).json();
  assert.equal(me.user.email, email);
  assert.equal(me.subscribed, false);
  await db.prepare("INSERT INTO app_subscriptions (user_id,product,status,expires_at,updated_at) VALUES (?,?,?,?,?)").bind(me.user.id, "monthly", "active", new Date(Date.now() + 86400000).toISOString(), new Date().toISOString()).run();
  me = await (await call("me", "GET", null, tok)).json();
  assert.equal(me.subscribed, true);

  assert.equal((await call("report", "POST", { kind: "listing", targetId: "abc", reason: "Looks fake" }, tok)).status, 200);
  assert.equal((await call("report", "POST", { kind: "bogus", targetId: "abc", reason: "x" }, tok)).status, 400);
  assert.equal((await call("block", "POST", { key: "Scammer@Example.com" }, tok)).status, 200);
  assert.equal((await db.prepare("SELECT blocked_key k FROM app_blocks WHERE user_id=?").bind(me.user.id).first()).k, "scammer@example.com");
  assert.equal((await call("device", "POST", { token: "ExponentPushToken[x]", platform: "ios" }, tok)).status, 200);
  assert.equal((await call("steve", "POST", { question: "hi" }, tok)).status, 503, "no key configured");

  await putCode("111111", 5);
  assert.equal((await call("auth/verify", "POST", { email, code: "111111" })).status, 400, "locked after 5 tries");

  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").bind("appdeltest01", "h", "live", "m", "M", email, "{}", "t", "t").run();
  assert.equal((await call("me", "DELETE", {}, tok)).status, 400, "needs confirm");
  assert.equal((await call("me", "DELETE", { confirm: true }, tok)).status, 200);
  assert.equal((await call("me", "GET", null, tok)).status, 401);
  assert.equal(await db.prepare("SELECT 1 x FROM sublease_listings WHERE id='appdeltest01'").first(), null);
  assert.equal(await db.prepare("SELECT 1 x FROM app_users WHERE email=?").bind(email).first(), null);
});

test("app accounts: a paid War Room owner gets in without a new subscription", async () => {
  const { createHash } = await import("node:crypto");
  const sha = (s) => createHash("sha256").update(s).digest("hex");
  const email = "paid.owner@example.com";
  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind("apppaidtest1", "h", "live", "m", "Kent, OH", email, JSON.stringify({ title: "Room", rent: 700 }), "t", "t", "t").run();
  await db.prepare("INSERT INTO app_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,0)").bind(email, sha(email + ":222222"), Date.now() + 600000).run();
  const { token } = await (await mf.dispatchFetch(origin + "/api/app/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code: "222222" }) })).json();
  const me = await (await mf.dispatchFetch(origin + "/api/app/me", { headers: { Authorization: "Bearer " + token } })).json();
  assert.equal(me.subscribed, true);
  assert.equal(me.listing.id, "apppaidtest1");
});

test("flyer page renders for a live listing and 404s otherwise", async () => {
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind("flyertest01", "h", "live", "kent", "Kent, OH", "f@example.com", JSON.stringify({ title: "Room near <campus>", rent: 650, bedrooms: 3, bathrooms: 2, area: "The Quarters", startDate: "2027-01-10", endDate: "2027-07-31", incentiveFree: "month", incentiveFee: "covered" }), now, now, now).run();
  const ok = await mf.dispatchFetch(origin + "/api/sublease/flyer/flyertest01");
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /LeaseEscape/); assert.match(html, /First month free/); assert.match(html, /\$650/); assert.ok(!html.includes("<campus>"), "escaped");
  assert.equal((await mf.dispatchFetch(origin + "/api/sublease/flyer/nope123456")).status, 404);
});

test("city watch: signup validates, and public listings expose video link and school-email flag", async () => {
  const post = (b) => mf.dispatchFetch(origin + "/api/sublease/watch", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.77" }, body: JSON.stringify(b) });
  assert.equal((await post({ email: "nope", market: "kent" })).status, 400);
  assert.equal((await post({ email: "w@example.com", market: "BAD MARKET" })).status, 400);
  assert.equal((await post({ email: "w@example.com", market: "kent-watch", marketName: "Kent" })).status, 200);
  assert.equal((await post({ email: "w@example.com", market: "kent-watch", marketName: "Kent" })).status, 200);
  const rows = await db.prepare("SELECT COUNT(*) c FROM sublease_watch WHERE market='kent-watch'").first();
  assert.equal(rows.c, 1);
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind("videotest001", "h", "live", "vidmkt", "Vid, OH", "kid@kent.edu", JSON.stringify({ title: "Room", rent: 600, videoUrl: "https://youtu.be/abc" }), now, now, now).run();
  const j = await (await mf.dispatchFetch(origin + "/api/sublease/listings?market=vidmkt")).json();
  assert.equal(j.items[0].videoUrl, "https://youtu.be/abc");
  assert.equal(j.items[0].schoolEmail, true);
  assert.ok(!JSON.stringify(j).includes("kid@kent.edu"), "email not exposed");
});

test("flyer: renders each template with price, perk, urgency, description and call to action", async () => {
  const now = new Date().toISOString();
  const soon = new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10);
  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind("flyertest001", "h", "live", "flymkt", "Kent, OH", "o@example.com", JSON.stringify({ title: "Furnished 2 bed by campus", area: "The Quarters", rent: 700, bedrooms: 2, bathrooms: 1, furnished: "yes", utilities: "some", startDate: soon, endDate: "2027-07-31", incentiveFree: "month", incentiveFee: "covered", description: "Great place, five minute walk to class, quiet roommates." }), now, now, now).run();
  for (const sty of ["navy", "orange", "clean", "pop"]) {
    const r = await mf.dispatchFetch(origin + "/api/sublease/flyer/flyertest001?s=" + sty);
    assert.equal(r.status, 200);
    const html = await r.text();
    for (const need of ["$700", "FIRST MONTH FREE", "Signing fee covered", "days away", "Message me now to claim it", "quiet roommates"]) assert.ok(html.includes(need), sty + " missing " + need);
    if (sty === "navy") (await import("node:fs")).writeFileSync("/tmp/flyer-navy.html", html);
    if (sty === "pop") (await import("node:fs")).writeFileSync("/tmp/flyer-pop.html", html);
  }
});

test("community: boosted members post and reply, links are blocked, team badge, hide and block work", async () => {
  const { createHash } = await import("node:crypto");
  const sha = (s) => createHash("sha256").update(s).digest("hex");
  const login = async (em, code) => {
    await db.prepare("INSERT OR REPLACE INTO app_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,0)").bind(em, sha(em + ":" + code), Date.now() + 600000).run();
    return (await (await mf.dispatchFetch(origin + "/api/app/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: em, code }) })).json()).token;
  };
  const call = (t, path, method = "GET", b) => mf.dispatchFetch(origin + path, { method, headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.77", Authorization: "Bearer " + t }, body: b ? JSON.stringify(b) : undefined });
  const member = await login("comm.member@example.com", "444444");
  const free = await login("comm.free@example.com", "555555");
  const team = await login("support@astroprostudentresourcecenter.com", "666666");
  await db.prepare("INSERT INTO app_subscriptions (user_id,product,status,expires_at,updated_at) SELECT id,'sub','active',?,? FROM app_users WHERE email=?").bind(new Date(Date.now() + 86400000).toISOString(), "t", "comm.member@example.com").run();
  // everyone can read the seeded team posts; only members can post
  const feed = await (await call(free, "/api/app/community/posts")).json();
  assert.ok(feed.posts.length >= 3); assert.equal(feed.canPost, false);
  assert.ok(feed.posts[0].team && feed.posts[0].pinned);
  assert.equal((await call(free, "/api/app/community/posts", "POST", { kind: "tip", body: "hello there everyone" })).status, 402);
  // member posts; links and phone numbers are rejected
  assert.equal((await call(member, "/api/app/community/posts", "POST", { kind: "working", body: "check https://evil.example" })).status, 400);
  assert.equal((await call(member, "/api/app/community/posts", "POST", { kind: "working", body: "text me 555 123 4567" })).status, 400);
  assert.equal((await call(member, "/api/app/community/posts", "POST", { kind: "bogus", body: "hello there" })).status, 400);
  const made = await call(member, "/api/app/community/posts", "POST", { kind: "working", body: "Free first month got me 6 messages in a day" });
  assert.equal(made.status, 201);
  const { id } = await made.json();
  // team replies with a badge; a reply bumps the count
  assert.equal((await call(team, "/api/app/community/replies", "POST", { postId: id, body: "Love this. Keep answering fast." })).status, 201);
  const thread = await (await call(member, "/api/app/community/thread?id=" + id)).json();
  assert.equal(thread.replies.length, 1); assert.equal(thread.replies[0].team, true); assert.equal(thread.post.replies, 1); assert.equal(thread.post.mine, true);
  // like toggles
  assert.equal((await (await call(member, "/api/app/community/like", "POST", { postId: id })).json()).liked, true);
  assert.equal((await (await call(member, "/api/app/community/like", "POST", { postId: id })).json()).liked, false);
  // blocking an author hides their posts
  const authorKey = (await (await call(free, "/api/app/community/posts")).json()).posts.find((p) => p.id === id).userKey;
  await call(free, "/api/app/block", "POST", { key: "user:" + authorKey });
  assert.ok(!(await (await call(free, "/api/app/community/posts")).json()).posts.some((p) => p.id === id));
  // others cannot remove it, the team can
  assert.equal((await call(free, "/api/app/community/hide", "POST", { id })).status, 402);
  assert.equal((await call(team, "/api/app/community/hide", "POST", { id })).status, 200);
  assert.ok(!(await (await call(team, "/api/app/community/posts")).json()).posts.some((p) => p.id === id));
  // posts can be reported
  assert.equal((await call(free, "/api/app/report", "POST", { kind: "post", targetId: id, reason: "spam" })).status, 200);
});

test("app listing: saved unpaid, goes live when they subscribe; leads and blocks work", async () => {
  const { createHash } = await import("node:crypto");
  const sha = (s) => createHash("sha256").update(s).digest("hex");
  const email = "subscriber.one@example.com";
  const login = async (em, code) => {
    await db.prepare("INSERT OR REPLACE INTO app_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,0)").bind(em, sha(em + ":" + code), Date.now() + 600000).run();
    return (await (await mf.dispatchFetch(origin + "/api/app/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: em, code }) })).json()).token;
  };
  const call = (t, path, method = "GET", b) => mf.dispatchFetch(origin + path, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + t }, body: b ? JSON.stringify(b) : undefined });
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const listing = { market: "kent", marketName: "Kent State, OH", area: "The Quarters", title: "Room in 4 bed near campus", description: "Furnished room, great roommates, five minute walk to campus.", ownerName: "Maya", permission: "approved", furnished: "yes", utilities: "some", startDate: "2027-01-10", endDate: "2027-05-10", rent: 700, bedrooms: 4, bathrooms: 2, type: "sublease", photos: [photo], consent: true };
  const t1 = await login(email, "333333");
  const bad = await call(t1, "/api/app/listing", "POST", { ...listing, photos: [] });
  assert.equal(bad.status, 400);
  const made = await call(t1, "/api/app/listing", "POST", listing);
  assert.equal(made.status, 201);
  const l = (await made.json()).listing;
  assert.equal(l.status, "live"); // free listings go live right away for 30 days
  assert.equal(l.photos, 1);
  assert.equal((await (await call(t1, "/api/app/me")).json()).subscribed, false);
  assert.ok(Date.parse(l.expiresAt) > Date.now() + 25 * 86400000 && Date.parse(l.expiresAt) < Date.now() + 35 * 86400000);
  assert.match(l.url, /sublease-listing\.html\?id=/);
  await db.prepare("INSERT INTO app_subscriptions (user_id,product,status,expires_at,updated_at) SELECT id,'sub','active',?,? FROM app_users WHERE email=?").bind(new Date(Date.now() + 86400000).toISOString(), "t", email).run();
  const live = (await (await call(t1, "/api/app/listing")).json()).listing;
  assert.equal(live.status, "live"); // paying extends it
  assert.ok(Date.parse(live.expiresAt) > Date.now() + 50 * 86400000);
  assert.equal((await call(t1, "/api/app/listing", "POST", listing)).status, 409);
  const upd = await (await call(t1, "/api/app/listing/update", "POST", { rent: 675 })).json();
  assert.equal(upd.listing.rent, 675);
  await db.prepare("INSERT INTO sublease_leads (id,listing_id,name,email,phone,message,flagged,created_at) VALUES (?,?,?,?,?,?,?,?)").bind("lead1", l.id, "Chris T.", "chris@example.com", "", "Can I send a deposit first?", 1, "2027-01-01T00:00:00Z").run();
  await db.prepare("INSERT INTO sublease_leads (id,listing_id,name,email,phone,message,flagged,created_at) VALUES (?,?,?,?,?,?,?,?)").bind("lead2", l.id, "Jordan", "jordan@example.com", "", "Still available?", 0, "2027-01-02T00:00:00Z").run();
  assert.equal((await (await call(t1, "/api/app/leads")).json()).leads.length, 2);
  await call(t1, "/api/app/block", "POST", { key: "Chris T." });
  const after = (await (await call(t1, "/api/app/leads")).json()).leads;
  assert.deepEqual(after.map((x) => x.name), ["Jordan"]);
  assert.equal((await (await call(t1, "/api/app/listing/update", "POST", { status: "paused" })).json()).listing.status, "paused");
  // another user cannot see or change it
  const t2 = await login("someone.else@example.com", "444444");
  assert.equal((await (await call(t2, "/api/app/listing")).json()).listing, null);
  assert.equal((await call(t2, "/api/app/listing/update", "POST", { rent: 1 })).status, 404);
});

test("app subscriptions: RevenueCat webhook needs the secret and turns access on and off", async () => {
  const { createHash } = await import("node:crypto");
  const sha = (x) => createHash("sha256").update(x).digest("hex");
  const email = "hook.user@example.com";
  await db.prepare("INSERT OR REPLACE INTO app_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,0)").bind(email, sha(email + ":555555"), Date.now() + 600000).run();
  const tok = (await (await mf.dispatchFetch(origin + "/api/app/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code: "555555" }) })).json()).token;
  const me = async () => (await (await mf.dispatchFetch(origin + "/api/app/me", { headers: { Authorization: "Bearer " + tok } })).json());
  const uid = (await me()).user.id;
  const hook = (auth, ev) => mf.dispatchFetch(origin + "/api/app/rc-webhook", { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify({ event: ev }) });
  assert.equal((await hook(null, { type: "INITIAL_PURCHASE", app_user_id: uid })).status, 401);
  assert.equal((await hook("wrong", { type: "INITIAL_PURCHASE", app_user_id: uid })).status, 401);
  assert.equal((await me()).subscribed, false);
  const good = "Bearer test-hook-secret";
  assert.equal((await hook(good, { type: "INITIAL_PURCHASE", app_user_id: uid, product_id: "hq", expiration_at_ms: Date.now() + 86400000 * 30 })).status, 200);
  assert.equal((await me()).subscribed, true);
  assert.equal((await hook(good, { type: "EXPIRATION", app_user_id: uid, expiration_at_ms: Date.now() - 1000 })).status, 200);
  assert.equal((await me()).subscribed, false);
  // one-time purchase: 60 days, and buying again adds another 60
  assert.equal((await hook(good, { type: "NON_RENEWING_PURCHASE", app_user_id: uid, product_id: "hq60", purchased_at_ms: Date.now() })).status, 200);
  assert.equal((await me()).subscribed, true);
  const e1 = (await db.prepare("SELECT expires_at FROM app_subscriptions WHERE user_id=?").bind(uid).first()).expires_at;
  assert.ok(Date.parse(e1) > Date.now() + 59 * 86400000);
  await hook(good, { type: "NON_RENEWING_PURCHASE", app_user_id: uid, product_id: "hq60", purchased_at_ms: Date.now() });
  assert.ok(Date.parse((await db.prepare("SELECT expires_at FROM app_subscriptions WHERE user_id=?").bind(uid).first()).expires_at) > Date.parse(e1) + 59 * 86400000);
  assert.equal((await hook(good, { type: "INITIAL_PURCHASE", app_user_id: "nobody", expiration_at_ms: Date.now() + 1e9 })).status, 200); // unknown users are ignored
});

test("app review sign-in works only with the configured reviewer email and code", async () => {
  const verify = (email, code) => mf.dispatchFetch(origin + "/api/app/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code }) });
  assert.equal((await verify("reviewer@example.com", "000000")).status, 400);
  assert.equal((await verify("reviewer@example.com", "424242")).status, 200);
  assert.equal((await verify("someone.else@example.com", "424242")).status, 400);
});

test("sublease free tier: live at once for 30 days, two per email, upgrades to paid", async () => {
  const photo = "data:image/jpeg;base64," + "A".repeat(200);
  const api = (path, init = {}) =>
    mf.dispatchFetch(origin + "/api/sublease" + path, {
      ...init,
      headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.91", ...(init.headers || {}) },
    });
  const body = (n) => JSON.stringify({
    free: true, market: "c-free-tier-town", marketName: "Free Tier Town, TX", school: "Free Tier U", area: "Near Free Tier U",
    title: "2-bedroom sublease near Free Tier U", description: "A sunny two bedroom close to campus.",
    ownerName: "Fran", ownerEmail: "fran@example.com", permission: "not-asked", type: "sublease",
    furnished: "partly", utilities: "some", startDate: "2027-05-15", endDate: "2027-08-15",
    rent: 800 + n, bedrooms: 2, bathrooms: 1, photos: [photo], consent: true,
  });
  const a = await api("/listings", { method: "POST", body: body(0) });
  assert.equal(a.status, 201);
  const made = await a.json();
  assert.equal(made.live, true);
  // public right away, no payment
  assert.equal((await api("/listings/" + made.id)).status, 200);
  const mine = await (await api("/manage/" + made.id, { headers: { "x-manage-token": made.manageToken } })).json();
  assert.equal(mine.tier, "free");
  assert.equal(mine.paidAt, null);
  const days = (new Date(mine.expiresAt).getTime() - Date.now()) / 86400000;
  assert.ok(days > 29 && days <= 30.01, "free listings last 30 days");
  // its market exists
  assert.ok((await (await api("/markets")).json()).items.some((m) => m.id === "c-free-tier-town"));
  // a student-created market is indexable and listed for the sitemap on its own
  const tplHtml = '<meta name="robots" content="noindex, nofollow"><title>Housing research in TPL_PLACE</title>';
  const mkPage = await customMarketPage({ DB: db }, "free-tier-town", tplHtml);
  assert.match(mkPage, /content="index, follow"/);
  assert.doesNotMatch(mkPage, /noindex/);
  assert.ok((await customMarketFiles({ DB: db })).includes("housing-free-tier-town.html"));
  assert.ok((await customMarketFiles({ DB: db })).includes("sublease-free-tier-town.html"));
  // the sublease page for a student-created school is built from the template, with every placeholder filled in
  const subTpl = await readFile("dist/sublease-c-tplmarket.html", "utf8").catch(() => null);
  if (subTpl) {
    const sub = await customMarketPage({ DB: db }, "free-tier-town", subTpl);
    assert.doesNotMatch(sub, /TPL_|tplmarket/);
    assert.match(sub, /rel="canonical" href="https:\/\/astroprostudentresourcecenter\.com\/sublease-free-tier-town\.html"/);
    assert.match(sub, /Free Tier Town, TX/);
    assert.match(sub, /content="index, follow"/);
  }
  assert.equal((await api("/listings", { method: "POST", body: body(1) })).status, 201);
  assert.equal((await api("/listings", { method: "POST", body: body(2) })).status, 409);
  // an owner unlock upgrades it to the paid War Room
  const act = await mf.dispatchFetch(origin + "/api/admin/sublease/activate", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ id: made.id }) });
  assert.equal((await act.json()).ok, true);
  const up = await (await api("/manage/" + made.id, { headers: { "x-manage-token": made.manageToken } })).json();
  assert.equal(up.tier, "paid");
  assert.ok(up.paidAt);
});

test("app partner picks: saved only with approval, unknown sites dropped", async () => {
  const email = "picks.student@example.com";
  await db.prepare("INSERT OR REPLACE INTO app_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,0)").bind(email, createHash("sha256").update(email + ":333333").digest("hex"), Date.now() + 600000).run();
  const json = { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.201" };
  const { token } = await (await mf.dispatchFetch(origin + "/api/app/auth/verify", { method: "POST", headers: json, body: JSON.stringify({ email, code: "333333" }) })).json();
  const call = (method, body) => mf.dispatchFetch(origin + "/api/app/picks", { method, headers: { ...json, Authorization: "Bearer " + token }, body: body && JSON.stringify(body) });
  assert.equal((await call("GET")).status, 404);
  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").bind("pickstest001", "h", "live", "housing-kent", "Kent, OH", email, "{}", new Date().toISOString(), new Date().toISOString()).run();
  assert.equal((await call("POST", { sites: ["zumper"] })).status, 400);
  assert.deepEqual((await (await call("POST", { sites: ["zumper", "bogus"], consent: true })).json()).sites, ["zumper"]);
  assert.deepEqual((await (await call("GET")).json()).sites, ["zumper"]);
});

test("team page: no data without the key; marking pages keeps the group count", async () => {
  const page = await mf.dispatchFetch(origin + "/api/sublease/team");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /team to-do/);
  assert.equal((await mf.dispatchFetch(origin + "/api/admin/sublease/todo")).status, 401);
  const h = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  await db.prepare("INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").bind("teamtest0001", "h", "live", "housing-kent", "Kent, OH", "t@example.com", JSON.stringify({ title: "Team test", rent: 500 }), new Date().toISOString(), new Date().toISOString()).run();
  const mark = (b) => mf.dispatchFetch(origin + "/api/admin/sublease/boost", { method: "POST", headers: h, body: JSON.stringify({ id: "teamtest0001", ...b }) });
  await mark({ groups: 7 });
  await mark({ pages: true });
  const items = (await (await mf.dispatchFetch(origin + "/api/admin/sublease/todo", { headers: h })).json()).items;
  const row = items.find((i) => i.id === "teamtest0001");
  assert.deepEqual([row.groups, row.pages], [7, 1]);
});

test("Esc only opens screens on its list", async () => {
  const { parseSteps } = await import("../worker/esc.mjs");
  const got = parseSteps('Sure: {"steps":[{"go":"landlord","say":"Ask them."},{"go":"delete_account","say":"x"},{"go":"groups","say":""}]}');
  assert.deepEqual(got, [{ go: "landlord", say: "Ask them." }]);
  assert.deepEqual(parseSteps("not json"), []);
});

test("outside posts: only allowed links, contact details stripped, students wait for approval", async () => {
  const { scrub, sourceOf } = await import("../worker/market.mjs");
  const h = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  assert.equal(scrub("Unit 204, call 330-555-1212 or a@b.com #12", 100), ", call or");
  assert.equal(sourceOf("https://evil.example/facebook.com"), null);
  assert.equal(sourceOf("http://facebook.com/x"), null);
  assert.equal(sourceOf("https://www.facebook.com/groups/1/posts/2").source, "Facebook");
  const add = (b) => mf.dispatchFetch(origin + "/api/admin/sublease/outside", { method: "POST", headers: h, body: JSON.stringify(b) });
  const post = { action: "add", market: "housing-kent", url: "https://www.zillow.com/x", title: "2 bed near campus", consentBy: "Sam", consentHow: "text 12/27" };
  assert.equal((await add({ ...post, consentBy: "" })).status, 400);
  assert.equal((await add(post)).status, 200);
  const { items } = await (await mf.dispatchFetch(origin + "/api/sublease/outside?market=housing-kent")).json();
  assert.equal(items.length, 1); assert.equal(items[0].source, "Zillow"); assert.equal(items[0].consent_by, undefined);
  const jpg = "data:image/jpeg;base64,/9j/4AAQ";
  assert.equal((await add({ ...post, url: "https://apartments.example.com/relet", photo: jpg })).status, 200);
  const two = (await (await mf.dispatchFetch(origin + "/api/sublease/outside?market=housing-kent")).json()).items.find((i) => i.photo);
  assert.equal((await mf.dispatchFetch(origin + "/api/sublease/outside/photo/" + two.id)).headers.get("content-type"), "image/jpeg");
});

test("sublease two plans: $15 Post and $39.99 War Room set the plan, email the student, alert the owner, and Post can upgrade", async () => {
  const mail = [], notes = [];
  let answer = "";
  const h = {
    json: (data, status = 200) => Response.json(data, { status }),
    readJson: (r) => r.json(),
    isSameOrigin: () => true,
    quota: async () => true,
    notify: async (subject, body) => notes.push(subject + " | " + body),
    mail: async (m) => (mail.push(m), true),
    fetch: async () => new Response(answer),
  };
  const env = { DB: db, PAYPAL_PDT_TOKEN: "t" };
  const reply = (id, tx, gross) => "SUCCESS\n" + Object.entries({ payment_status: "Completed", receiver_email: "michael.squinn8989%40gmail.com", mc_currency: "USD", mc_gross: gross, item_number: id, txn_id: tx }).map(([k, v]) => k + "=" + v).join("\n");
  const pay = async (id, tx, gross) => { answer = reply(id, tx, gross); return (await handleSublease(new Request(origin + "/api/sublease/paypal-return", { method: "POST", body: JSON.stringify({ tx }) }), env, "/api/sublease/paypal-return", h)).json(); };
  const make = async (email, ip) => {
    const r = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": ip }, body: JSON.stringify({
      market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Plan test", description: "A place for the plan test to use.", ownerName: "Sam", ownerEmail: email, permission: "approved", type: "relet", furnished: "no", utilities: "no",
      startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: ["data:image/jpeg;base64," + "A".repeat(200)], consent: true }) });
    return (await r.json()).id;
  };
  const row = (id) => db.prepare("SELECT status, tier, txn_id FROM sublease_listings WHERE id=?").bind(id).first();

  const a = await make("post@example.com", "192.0.2.181");
  assert.deepEqual(await row(a), { status: "pending_payment", tier: "paid", txn_id: null });
  assert.deepEqual(await pay(a, "POSTTXN000001", "15.00"), { ok: true });
  assert.deepEqual(await row(a), { status: "live", tier: "post", txn_id: "POSTTXN000001" });
  assert.ok(mail.some((m) => m.to === "post@example.com" && /Post plan/.test(m.subject)));
  assert.ok(notes.some((n) => /PAID POST PLAN \$15\.00/.test(n)));
  assert.ok(!mail.some((m) => /\$\d/.test(m.text)), "the student's receipt does not quote prices");
  const sentBefore = mail.length;
  await pay(a, "POSTTXN000001", "15.00");
  assert.equal(mail.length, sentBefore, "a repeat notice does not email twice");

  // Post -> War Room for the difference
  assert.deepEqual(await pay(a, "UPTXN00000001", "24.99"), { ok: true });
  assert.equal((await row(a)).tier, "paid");
  assert.ok(notes.some((n) => /PAID UPGRADE TO WAR ROOM \$24\.99/.test(n)));
  assert.ok(mail.some((m) => /War Room is unlocked/.test(m.subject)));

  const b = await make("war@example.com", "192.0.2.182");
  assert.deepEqual(await pay(b, "WARTXN0000001", "39.99"), { ok: true });
  assert.deepEqual(await row(b), { status: "live", tier: "paid", txn_id: "WARTXN0000001" });
  assert.ok(notes.some((n) => /PAID WAR ROOM PLAN \$39\.99/.test(n)));
  assert.ok(mail.some((m) => m.to === "war@example.com" && /War Room plan/.test(m.text)));
  // under the Post price is rejected
  assert.equal((await pay(b, "TOOLOW0000001", "10.00")).ok, false);
});

test("war room login: emailed code, optional password, session opens the dashboard, logout ends it", async () => {
  const mail = [];
  const h = {
    json: (data, status = 200) => Response.json(data, { status }),
    readJson: (r) => r.json(),
    isSameOrigin: () => true,
    quota: async () => true,
    notify: async () => {},
    mail: async (m) => (mail.push(m), true),
    digest: async (v) => createHash("sha256").update(v).digest("hex"),
  };
  const env = { DB: db };
  const call = async (path, body, token) => {
    const res = await handleSublease(new Request(origin + path, { method: "POST", headers: token ? { "x-manage-token": token } : {}, body: JSON.stringify(body) }), env, path, h);
    return { status: res.status, body: await res.json() };
  };
  const mk = await mf.dispatchFetch(origin + "/api/sublease/listings", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.191" }, body: JSON.stringify({
    market: "housing-austin-tx", marketName: "Austin, TX", area: "West Campus", title: "Login test", description: "A place for the login test to use.", ownerName: "Lee", ownerEmail: "login@example.com", permission: "approved", type: "relet", furnished: "no", utilities: "no",
    startDate: "2027-05-15", endDate: "2027-08-15", rent: 700, bedrooms: 1, bathrooms: 1, photos: ["data:image/jpeg;base64," + "A".repeat(200)], consent: true }) });
  const id = (await mk.json()).id;
  assert.ok(id);

  // wrong password / unknown account: same generic failure
  assert.equal((await call("/api/sublease/account/login", { email: "login@example.com", password: "whatever1" })).status, 401);
  // ask for a code, read it from the email, log in and set a password in one step
  assert.equal((await call("/api/sublease/account/code", { email: "login@example.com" })).body.ok, true);
  const code = /(\d{6})/.exec(mail.filter((m) => m.to === "login@example.com").pop().subject)[1];
  assert.equal((await call("/api/sublease/account/verify", { email: "login@example.com", code: "000000" })).status, 400);
  const v = await call("/api/sublease/account/verify", { email: "login@example.com", code, newPassword: "correct horse" });
  assert.equal(v.status, 200);
  assert.ok(v.body.token.startsWith("s_"));
  assert.ok(v.body.listings.some((l) => l.id === id));
  assert.equal((await call("/api/sublease/account/verify", { email: "login@example.com", code })).status, 400, "a code works once");

  // the session token opens the owner dashboard calls
  assert.equal((await call("/api/sublease/account/status", { id }, v.body.token)).body.hasPassword, true);
  // password login works, and a wrong one does not
  const p = await call("/api/sublease/account/login", { email: "Login@Example.com", password: "correct horse" });
  assert.equal(p.status, 200);
  assert.equal((await call("/api/sublease/account/login", { email: "login@example.com", password: "nope nope nope" })).status, 401);
  // lockout after repeated misses
  for (let i = 0; i < 5; i++) await call("/api/sublease/account/login", { email: "login@example.com", password: "bad" + i });
  assert.equal((await call("/api/sublease/account/login", { email: "login@example.com", password: "correct horse" })).status, 429);
  // logout ends that session only
  await call("/api/sublease/account/logout", {}, v.body.token);
  assert.equal((await call("/api/sublease/account/status", { id }, v.body.token)).status, 401);
  // another email's session cannot open this listing
  assert.equal((await call("/api/sublease/account/status", { id }, "s_" + "0".repeat(48))).status, 401);
});
