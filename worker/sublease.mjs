import { postPhoto, livePosts, teamPosts, teamAction } from "./market.mjs";
import { TEAM_HTML, TEAM_CSS, TEAM_JS } from "./team.mjs";
// Sublease War Room API. Self-contained; index.mjs passes in its shared helpers.
import { PLAN, TIPS, platformList } from "../src/client/war-room-data.js";
import { stateNotes, defaultStateNote } from "../src/data/sublease-extra.mjs";
const ID = /^[a-z0-9]{12}$/;
const MARKET = /^[a-z0-9-]{2,60}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO = 450000;
const LIVE_DAYS = 60;
const FREE_DAYS = 30; // free listings: public on the site, no War Room, no Facebook page post
const EVENTS = ["view","calc_used","preview_open","cta_click","pay_click","form_open","form_submit"];
export const PAYPAL_DEFAULT_BUSINESS = "michael.squinn8989@gmail.com";
export const POST_PRICE = 15; // Post plan: live on the site plus our Facebook page and group posts
export const WAR_ROOM_PRICE = 39.99; // everything in Post plus the full War Room
export const UPGRADE_PRICE = 24.99; // Post -> War Room, the difference
export const PAYPAL_DEFAULT_PRICE = POST_PRICE; // the lowest plan: anything below this is rejected
// Decide whether a verified PayPal IPN pays for a listing. Pure so it can be tested.
// plan is decided by the amount paid: 39 or more is the War Room (39 so older $39 payments still count), 15 or more is Post.
export function ipnDecision(p, { business, price, warPrice = 39 }) {
  const get = (k) => (p.get(k) || "").trim();
  if (get("payment_status") !== "Completed") return { ok: false, why: "not completed" };
  if (get("receiver_email").toLowerCase() !== business.toLowerCase() && get("business").toLowerCase() !== business.toLowerCase())
    return { ok: false, why: "wrong receiver" };
  if (get("mc_currency") !== "USD") return { ok: false, why: "wrong currency" };
  if (!(Number(get("mc_gross")) >= price)) return { ok: false, why: "amount too low" };
  const id = get("item_number");
  if (!ID.test(id)) return { ok: false, why: "no listing" };
  const txn = get("txn_id");
  if (!txn || txn.length > 40) return { ok: false, why: "no txn" };
  const gross = Number(get("mc_gross"));
  return { ok: true, id, txn, gross, plan: gross >= warPrice ? "warroom" : "post" };
}
export const PERMISSION = ["approved", "pending", "not-asked", "not-allowed"];
const SCAM =
  /(wire transfer|western union|gift ?card|bitcoin|crypto|cash ?app|venmo first|zelle first|send (the )?deposit|out of the (country|state)|overseas|mail (you )?the keys|ship the keys|before (seeing|viewing)|without (seeing|viewing)|paypal friends)/i;

const clean = (v, max) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
const long = (v, max) =>
  typeof v === "string"
    ? v.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max)
    : "";
const rand = (bytes) =>
  [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
const slugId = () =>
  [...crypto.getRandomValues(new Uint8Array(12))]
    .map((x) => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36])
    .join("");
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });

export function validateListing(raw, opts = {}) {
  if (!raw || typeof raw !== "object") throw fail("Send listing details.");
  const out = {
    market: clean(raw.market, 60).toLowerCase(),
    marketName: clean(raw.marketName, 150),
    school: clean(raw.school, 150),
    area: clean(raw.area, 150),
    title: clean(raw.title, 120),
    description: long(raw.description, 2000),
    ownerName: clean(raw.ownerName, 100),
    ownerEmail: clean(raw.ownerEmail, 254).toLowerCase(),
    ownerPhone: clean(raw.ownerPhone, 40),
    permission: clean(raw.permission, 20),
    furnished: clean(raw.furnished, 10),
    utilities: clean(raw.utilities, 10),
    startDate: clean(raw.startDate, 10),
    endDate: clean(raw.endDate, 10),
    rent: Math.round(Number(raw.rent)),
    deposit: raw.deposit === "" || raw.deposit == null ? 0 : Math.round(Number(raw.deposit)),
    bedrooms: Math.round(Number(raw.bedrooms)),
    bathrooms: Number(raw.bathrooms),
    type: clean(raw.type, 12),
    incentiveFree: clean(raw.incentiveFree, 12) || "none",
    incentiveFee: clean(raw.incentiveFee, 12) || "none",
    incentiveOther: clean(raw.incentiveOther, 120),
    videoUrl: clean(raw.videoUrl, 300),
  };
  if (out.videoUrl && !/^https:\/\/[^\s<>"']{4,280}$/i.test(out.videoUrl)) throw fail("Paste a video link that starts with https://");
  if (!["none", "week", "half", "month", "twomonths"].includes(out.incentiveFree)) out.incentiveFree = "none";
  if (!["none", "split", "covered"].includes(out.incentiveFee)) out.incentiveFee = "none";
  if (!MARKET.test(out.market) || !out.marketName)
    throw fail("Choose your campus market.");
  if (!out.area) throw fail("Add the neighborhood or building name.");
  if (!out.title) throw fail("Add a short title for your listing.");
  if (out.description.length < 20)
    throw fail("Describe your place in at least a couple of sentences.");
  if (!out.ownerName) throw fail("Add your name.");
  if (!EMAIL.test(out.ownerEmail)) throw fail("Add a valid email address.");
  if (!["sublease", "relet", "assignment"].includes(out.type))
    throw fail("Choose sublease, relet or lease assignment.");
  if (!PERMISSION.includes(out.permission))
    throw fail("Tell us where you are with landlord permission.");
  if (out.permission === "not-allowed")
    throw fail(
      "Your lease says subleasing isn't allowed. Ask your landlord about a relet or lease-break program before you list.",
    );
  if (!["yes", "no", "partly"].includes(out.furnished))
    throw fail("Say whether the place is furnished.");
  if (!["yes", "no", "some"].includes(out.utilities))
    throw fail("Say whether utilities are included.");
  if (!DATE.test(out.startDate) || !DATE.test(out.endDate))
    throw fail("Choose move-in and move-out dates.");
  if (out.endDate <= out.startDate)
    throw fail("Move-out must be after move-in.");
  if (!Number.isFinite(out.rent) || out.rent < 1 || out.rent > 20000)
    throw fail("Enter the monthly rent.");
  if (!Number.isFinite(out.deposit) || out.deposit < 0 || out.deposit > 20000)
    throw fail("Enter a valid deposit, or leave it blank.");
  if (!Number.isInteger(out.bedrooms) || out.bedrooms < 0 || out.bedrooms > 10)
    throw fail("Enter the number of bedrooms (0 for a studio).");
  if (!Number.isFinite(out.bathrooms) || out.bathrooms < 0.5 || out.bathrooms > 10)
    throw fail("Enter the number of bathrooms.");
  if (opts.keepPhotos) return { data: out, photos: [] };
  const photos = Array.isArray(raw.photos) ? raw.photos.slice(0, 4) : [];
  for (const p of photos)
    if (typeof p !== "string" || !PHOTO.test(p) || p.length > MAX_PHOTO)
      throw fail("Photos must be JPEG images under about 330 KB each.");
  if (!photos.length) throw fail("Add at least one photo of the place.");
  if (raw.consent !== true)
    throw fail("Please confirm you have the right to list this place.");
  return { data: out, photos };
}

export function validatePhotos(list, max = 4) {
  const photos = Array.isArray(list) ? list.slice(0, max) : [];
  for (const p of photos)
    if (typeof p !== "string" || !PHOTO.test(p) || p.length > MAX_PHOTO)
      throw fail("Photos must be JPEG images under about 330 KB each.");
  return photos;
}

export function validateLead(raw) {
  const out = {
    listingId: clean(raw?.listingId, 12),
    name: clean(raw?.name, 100),
    email: clean(raw?.email, 254).toLowerCase(),
    phone: clean(raw?.phone, 40),
    message: long(raw?.message, 1500),
  };
  if (!ID.test(out.listingId)) throw fail("That listing was not found.", 404);
  if (!out.name) throw fail("Add your name.");
  if (!EMAIL.test(out.email)) throw fail("Add a valid email address.");
  if (out.message.length < 5) throw fail("Add a short message.");
  out.flagged = SCAM.test(out.message) ? 1 : 0;
  return out;
}

const publicListing = (row, photoCount) => {
  const d = JSON.parse(row.data_json);
  return {
    id: row.id,
    status: row.status,
    market: row.market,
    marketName: row.market_name,
    school: d.school,
    area: d.area,
    title: d.title,
    description: d.description,
    type: d.type,
    rent: d.rent,
    deposit: d.deposit,
    bedrooms: d.bedrooms,
    bathrooms: d.bathrooms,
    furnished: d.furnished,
    utilities: d.utilities,
    startDate: d.startDate,
    endDate: d.endDate,
    permission: d.permission,
    incentiveFree: d.incentiveFree || "none",
    incentiveFee: d.incentiveFee || "none",
    incentiveOther: d.incentiveOther || "",
    videoUrl: d.videoUrl || "",
    schoolEmail: /\.edu$/i.test(row.owner_email || ""),
    photos: photoCount,
    createdAt: row.created_at,
  };
};

async function ownerRow(request, env, h, id) {
  const token = request.headers.get("x-manage-token") || "";
  if (!ID.test(id) || token.length < 32) return null;
  const row = await env.DB.prepare("SELECT * FROM sublease_listings WHERE id=?")
    .bind(id)
    .first();
  if (!row) return null;
  // A sign-in session ("s_..." token) opens every listing that belongs to the signed-in email.
  if (token.startsWith("s_")) {
    const sess = await env.DB.prepare("SELECT email FROM sublease_sessions WHERE token_hash=? AND expires_at > ?").bind(await h.digest(token), new Date().toISOString()).first().catch(() => null);
    return sess && sess.email === String(row.owner_email || "").toLowerCase() ? row : null;
  }
  return (await h.digest(token)) === row.token_hash ? row : null;
}

// ---- Optional passwords: salted PBKDF2, a lockout after repeated misses, and 6-digit email codes as the way back in. ----
const PW_ITER = 100000;
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const pwHash = async (password, saltHex, iterations = PW_ITER) => {
  const salt = Uint8Array.from(saltHex.match(/../g).map((x) => parseInt(x, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
};
const SESSION_DAYS = 30;
const newSession = async (env, h, email, now) => {
  const token = "s_" + rand(24);
  await env.DB.prepare("INSERT INTO sublease_sessions (token_hash,email,created_at,expires_at) VALUES (?,?,?,?)").bind(await h.digest(token), email, now, new Date(Date.now() + SESSION_DAYS * 86400000).toISOString()).run();
  await env.DB.prepare("DELETE FROM sublease_sessions WHERE expires_at < ?").bind(now).run().catch(() => null);
  const { results } = await env.DB.prepare("SELECT id, status, json_extract(data_json,'$.title') title FROM sublease_listings WHERE owner_email=? AND status!='deleted' ORDER BY created_at DESC LIMIT 20").bind(email).all();
  return { ok: true, token, listings: results.map((r) => ({ id: r.id, title: r.title, status: r.status })) };
};
const PW_OK = (pw) => typeof pw === "string" && pw.length >= 8 && pw.length <= 100;
const photoCounts = async (env, ids) => {
  if (!ids.length) return {};
  const { results } = await env.DB.prepare(
    `SELECT listing_id, COUNT(*) c FROM sublease_photos WHERE listing_id IN (${ids.map(() => "?").join(",")}) GROUP BY listing_id`,
  )
    .bind(...ids)
    .all();
  return Object.fromEntries(results.map((r) => [r.listing_id, r.c]));
};

// Records a payment PayPal has confirmed. Safe to call more than once for the same payment.
// d.plan is "post" ($15) or "warroom" ($39.99). A Post listing can later be upgraded to the War Room for the difference.
const PLAN_NAME = { post: "Post plan", warroom: "War Room plan" };
const money2 = (n) => "$" + Number(n || 0).toFixed(2);
const recordPayment = async (env, h, d, now, mark) => {
  let emailed = false;
  const expires = new Date(Date.now() + LIVE_DAYS * 86400000).toISOString();
  const tier = d.plan === "post" ? "post" : "paid";
  const SET = "UPDATE sublease_listings SET tier=?, status=CASE WHEN status='filled' THEN status ELSE 'live' END, paid_at=?, expires_at=?, txn_id=?, updated_at=? WHERE ";
  const r = await env.DB.prepare(SET + "id=? AND txn_id IS NULL").bind(tier, now, expires, d.txn, now, d.id).run().catch(() => null);
  let hit = r?.meta?.changes === 1 ? d.id : null;
  if (!hit) {
    const r2 = await env.DB.prepare(SET + "pay_code=? AND txn_id IS NULL").bind(tier, now, expires, d.txn, now, d.id).run().catch(() => null);
    if (r2?.meta?.changes === 1) hit = d.id;
  }
  const who = async () => (await env.DB.prepare("SELECT id, owner_email, market_name, json_extract(data_json,'$.ownerName') name FROM sublease_listings WHERE id=? OR pay_code=?").bind(d.id, d.id).first().catch(() => null)) || {};
  if (hit) {
    await mark(d.plan === "post" ? "ipn_post_live" : "ipn_listing_live");
    await shareAlert(env, h, hit);
    const own = await who();
    const city = own.market_name || "your city";
    if (own.owner_email)
      emailed = await sendStudent(
        h,
        own.owner_email,
        d.plan === "post" ? "Payment received: your listing is live (Post plan)" : "Payment received: your Sublease War Room is unlocked",
        d.plan === "post"
          ? ["Thank you! Your payment is confirmed and you're on the Post plan.", "Your listing is live on the AstroPro Student Resource Center for " + LIVE_DAYS + " days. We're also posting it on our main Facebook page and sharing it into the student groups we have access to in " + city + ". You get an email each time a student messages you.", "Open your dashboard to see your listing and your messages. Want the full War Room too? You can upgrade from your dashboard any time."]
          : ["Thank you! Your payment is confirmed and you're on the War Room plan.", "Your listing is live on the AstroPro Student Resource Center for " + LIVE_DAYS + " days. We're posting it on our main Facebook page and sharing it into the student groups we have access to in " + city + ", and your full War Room is open: access to 22 other platforms, landlord management, Listing Coach, Lead Finder and your 30-day sublease strategy.", "Use the private link we emailed when you saved your listing, or tap below and enter this email address to get a new one."],
        d.plan === "post" ? "Open my dashboard" : "Open my War Room",
        SITE(env) + "/sublease-manage.html",
      );
    await h.notify?.(
      "PAID " + PLAN_NAME[d.plan].toUpperCase() + " " + money2(d.gross) + ": " + city + " (" + d.id + ")",
      "Plan: " + PLAN_NAME[d.plan] + "\nPaid: " + money2(d.gross) + " (PayPal " + d.txn + ")\nListing: " + d.id + "\nStudent: " + (own.name || "") + " <" + (own.owner_email || "no email") + ">\nMarket: " + (own.market_name || "") + "\nLive for " + LIVE_DAYS + " days. " + (d.plan === "post" ? "Post it on the Facebook page and in the city's groups (see the share alert)." : "Post it on the Facebook page and in the city's groups (see the share alert); their War Room is open.") + "\nReceipt email to student: " + (emailed ? "sent" : "NOT sent"),
    );
    return emailed;
  }
  // Already has a payment on file: a bigger payment from a Post listing is the upgrade to the War Room.
  if (d.gross >= UPGRADE_PRICE - 0.001) {
    const up = await env.DB.prepare("UPDATE sublease_listings SET tier='paid', updated_at=? WHERE id=? AND tier='post'").bind(now, d.id).run().catch(() => null);
    if (up?.meta?.changes === 1) {
      await mark("ipn_upgrade");
      const own = await who();
      if (own.owner_email)
        emailed = await sendStudent(h, own.owner_email, "Payment received: your War Room is unlocked", ["Thank you! Your upgrade is confirmed and your listing is now on the War Room plan.", "Your full War Room is open: access to 22 other platforms, landlord management, Listing Coach, Lead Finder and your 30-day sublease strategy."], "Open my War Room", SITE(env) + "/sublease-manage.html");
      await h.notify?.("PAID UPGRADE TO WAR ROOM " + money2(d.gross) + ": " + (own.market_name || "") + " (" + d.id + ")", "Plan: upgrade from Post to War Room\nPaid: " + money2(d.gross) + " (PayPal " + d.txn + ")\nListing: " + d.id + "\nStudent: " + (own.name || "") + " <" + (own.owner_email || "no email") + ">\nReceipt email to student: " + (emailed ? "sent" : "NOT sent"));
      return emailed;
    }
  }
  const exists = await env.DB.prepare("SELECT 1 x FROM sublease_listings WHERE id=? OR pay_code=?").bind(d.id, d.id).first().catch(() => null);
  if (!exists) {
    if (d.plan === "post") {
      await h.notify?.("Payment with no listing attached (" + money2(d.gross) + ")", "PayPal payment " + d.txn + " for " + money2(d.gross) + " came in with item number " + d.id + ", but there is no listing with that number. Check PayPal and reach out to the payer.");
      return false;
    }
    const c = await env.DB.prepare("INSERT OR IGNORE INTO sublease_credits (code,txn_id,paid_at) VALUES (?,?,?)").bind(d.id, d.txn, now).run().catch(() => null);
    if (c?.meta?.changes === 1) await mark("ipn_credited");
    if (c?.meta?.changes === 1) {
      const it = await env.DB.prepare("SELECT email FROM sublease_intents WHERE code=?").bind(d.id).first().catch(() => null);
      const link = SITE(env) + "/sublease-war-room.html?code=" + d.id + "#start";
      const sent = it?.email ? await sendStudent(h, it.email, "Payment received: finish your Sublease War Room listing", ["Thank you! Your War Room payment went through.", "Next step: fill out your listing (about 5 minutes). We'll build your ready-to-post ads and your private dashboard right after."], "Fill out my listing", link) : false;
      emailed = sent;
      await h.notify?.(
        "Sublease War Room payment received" + (it?.email ? " from " + it.email : ""),
        "PayPal payment " + d.txn + " confirmed (pay code " + d.id + ")." + (it?.email ? "\nStudent: " + it.email + (sent ? " (we emailed them the form link)" : " (we could NOT email them, send them this link: " + link + ")") : "\nWe have no email for this payer. Form link: " + link) + "\n\nThey can now fill out the onboarding form.",
      );
    }
  }
  return emailed;
};

export async function handleSublease(request, env, path, h) {
  const { json } = h;
  if (!env.DB)
    return json({ error: "The Sublease War Room is temporarily unavailable." }, 503);
  const now = new Date().toISOString();
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const day = new Date().toISOString().slice(0, 10);

  // Team to-do page. Static files only; its data comes from the key-protected admin API.
  const team = { "/api/sublease/team": [TEAM_HTML, "text/html"], "/api/sublease/team.js": [TEAM_JS, "text/javascript"], "/api/sublease/team.css": [TEAM_CSS, "text/css"] }[path];
  if (team && request.method === "GET") return new Response(team[0], { headers: { "content-type": team[1] + "; charset=utf-8", "x-robots-tag": "noindex" } });

  if (path === "/api/sublease/outside" && request.method === "GET")
    return json({ items: await livePosts(env, new URL(request.url).searchParams.get("market")).catch(() => []) });

  // PayPal Instant Payment Notification: verified server-to-server, then extends the listing.
  if (path === "/api/sublease/paypal-ipn" && request.method === "POST") {
    const raw = await request.text();
    if (raw.length > 8000) return new Response("too large", { status: 413 });
    const mark = (name) =>
      env.DB.prepare("INSERT INTO sublease_events (day,name,n) VALUES (?,?,1) ON CONFLICT(day,name) DO UPDATE SET n=n+1").bind(now.slice(0, 10), name).run().catch(() => null);
    await mark("ipn_received");
    const verify = await (h.fetch || fetch)("https://ipnpb.paypal.com/cgi-bin/webscr", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "AstroPro-IPN" },
      body: "cmd=_notify-validate&" + raw,
    }).catch(() => null);
    if (!verify || (await verify.text()).trim() !== "VERIFIED") {
      await mark("ipn_unverified");
      return new Response("ignored");
    }
    const d = ipnDecision(new URLSearchParams(raw), {
      business: env.PAYPAL_BUSINESS_EMAIL || PAYPAL_DEFAULT_BUSINESS,
      price: PAYPAL_DEFAULT_PRICE,
    });
    if (!d.ok) {
      await mark("ipn_rejected");
      return new Response("ignored");
    }
    await recordPayment(env, h, d, now, mark);
    return new Response("ok");
  }

  // The buyer is back from PayPal with a transaction number: ask PayPal about it ourselves (PDT),
  // so a listing does not depend on PayPal being able to reach us.
  if (path === "/api/sublease/paypal-return" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    if (!env.PAYPAL_PDT_TOKEN) return json({ ok: false, why: "not set up" });
    const raw = await h.readJson(request).catch(() => ({}));
    const tx = clean(raw.tx, 40);
    if (!/^[A-Za-z0-9]{8,32}$/.test(tx)) return json({ error: "Invalid transaction." }, 400);
    if (!(await h.quota(env.DB, "sublease-pdt:" + ip + ":" + day, 30, Date.now() + 86400000)))
      return json({ error: "Too many attempts. Try again tomorrow." }, 429);
    const mark = (name) =>
      env.DB.prepare("INSERT INTO sublease_events (day,name,n) VALUES (?,?,1) ON CONFLICT(day,name) DO UPDATE SET n=n+1").bind(now.slice(0, 10), name).run().catch(() => null);
    const res = await (h.fetch || fetch)("https://www.paypal.com/cgi-bin/webscr", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "AstroPro-PDT" },
      body: new URLSearchParams({ cmd: "_notify-synch", tx, at: env.PAYPAL_PDT_TOKEN }).toString(),
    }).catch(() => null);
    const lines = res ? (await res.text()).split(/\r?\n/).filter(Boolean) : [];
    if (lines[0] !== "SUCCESS") {
      await mark("pdt_unverified");
      return json({ ok: false, why: "not confirmed" });
    }
    const p = new URLSearchParams(lines.slice(1).join("&"));
    const d = ipnDecision(p, {
      business: env.PAYPAL_BUSINESS_EMAIL || PAYPAL_DEFAULT_BUSINESS,
      price: PAYPAL_DEFAULT_PRICE,
    });
    if (!d.ok || d.txn !== tx) {
      await mark("pdt_rejected");
      return json({ ok: false, why: d.why || "mismatch" });
    }
    await mark("pdt_confirmed");
    await recordPayment(env, h, d, now, mark);
    return json({ ok: true });
  }

  // Anonymous funnel counts (no personal data): one counter per day and step.
  if (path === "/api/sublease/event" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    if (!EVENTS.includes(raw.name)) return json({ error: "Unknown event." }, 400);
    await env.DB.prepare("INSERT INTO sublease_events (day,name,n) VALUES (?,?,1) ON CONFLICT(day,name) DO UPDATE SET n=n+1")
      .bind(now.slice(0, 10), raw.name)
      .run()
      .catch(() => null);
    return json({ ok: true });
  }

  // Owner taps this link (from an alert email) after seeing the payment in PayPal: records the payment and emails the student their form link.
  // Opening the link only shows a button, so a mail scanner that follows links cannot approve a payment.
  if (path === "/api/sublease/owner-unlock" && ["GET", "POST"].includes(request.method)) {
    const code = clean(new URL(request.url).searchParams.get("code"), 20).toLowerCase(),
      t = clean(new URL(request.url).searchParams.get("t"), 64);
    const page = (msg, status = 200, extra = "") => new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 20px;color:#172447"><h2>' + htmlEsc(msg[0]) + "</h2><p>" + htmlEsc(msg[1]) + "</p>" + extra, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    if (!ID.test(code) || !t || t !== (await unlockToken(env, code))) return page(["Link not valid", "This unlock link is wrong or expired."], 403);
    const listing = () => env.DB.prepare("SELECT id, json_extract(data_json,'$.title') title, txn_id FROM sublease_listings WHERE id=? OR pay_code=?").bind(code, code).first();
    const before = await listing();
    if (before?.txn_id) return page(["Already recorded", '"' + before.title + '" already has a payment on it. Nothing to do.']);
    const it = await env.DB.prepare("SELECT email FROM sublease_intents WHERE code=?").bind(code).first();
    if (request.method === "GET") {
      const base = "/api/sublease/owner-unlock?code=" + code + "&t=" + t;
      const btn = (plan, label) => '<form method="post" action="' + base + "&plan=" + plan + '" style="margin:10px 0"><button style="background:#E77B25;color:#fff;border:0;padding:14px 24px;border-radius:8px;font-weight:700;font-size:16px">' + label + "</button></form>";
      return page(["Did you get this payment?", "Check PayPal for a payment with item number " + code + (before && before.id !== code ? " or " + before.id : "") + (it?.email ? " (student: " + it.email + ")" : "") + ". Only tap a button if you see it, and pick the amount you see."], 200, btn("post", "Yes, I was paid $15 (Post plan)") + btn("warroom", "Yes, I was paid $39.99 (War Room)"));
    }
    const mPlan = new URL(request.url).searchParams.get("plan") === "post" ? "post" : "warroom";
    const sent = await recordPayment(env, h, { id: code, txn: "MANUAL-" + code, plan: mPlan, gross: mPlan === "post" ? POST_PRICE : WAR_ROOM_PRICE }, now, async () => {});
    if (before) return page(["Listing is live", '"' + before.title + '" is now live for ' + LIVE_DAYS + " days." + (sent ? " We emailed the student." : " We could not email the student, so please let them know.")]);
    const link = SITE(env) + "/sublease-war-room.html?code=" + code + "#start";
    return page(["Unlocked", it?.email ? (sent ? "Their form is unlocked and we emailed " + it.email + " the link." : "Their form is unlocked. Send them this link if they do not have it: " + link) : "Their form is unlocked. We have no email for them. Link: " + link]);
  }

  // Checkout started: capture the email so the form link can always reach the student.
  if (path === "/api/sublease/intent" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const code = clean(raw.code, 20).toLowerCase(),
      email = clean(raw.email, 254).toLowerCase();
    if (!ID.test(code) || !EMAIL_RE.test(email)) return json({ error: "Enter a valid email so we can send your link." }, 400);
    if (!(await h.quota(env.DB, "sublease-intent:" + ip + ":" + day, 20, Date.now() + 86400000)))
      return json({ error: "Too many attempts. Try again tomorrow." }, 429);
    const existing = await env.DB.prepare("SELECT 1 x FROM sublease_intents WHERE code=?").bind(code).first();
    await env.DB.prepare("INSERT INTO sublease_intents (code,email,created_at) VALUES (?,?,?) ON CONFLICT(code) DO UPDATE SET email=excluded.email").bind(code, email, now).run();
    if (!existing)
      await h.notify?.(
        "Sublease War Room: " + email + " is heading to PayPal",
        "A student entered " + email + " and clicked Pay.\nPay code: " + code + "\n\nYou will get a payment email if PayPal confirms it. If you see a payment in PayPal with item number " + code + " and no payment email follows, tap this to unlock their form and email them the link:\n" + (await unlockUrl(env, code)),
      );
    return json({ ok: true });
  }

  // Sign in by email: we send a fresh private link for each listing (or the form link if they paid but never filled it).
  // ---- Account: log in with a password, or with a 6-digit code emailed to you. ----
  if (path === "/api/sublease/account/login" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const email = clean(raw.email, 254).toLowerCase();
    const password = typeof raw.password === "string" ? raw.password : "";
    const bad = () => json({ error: "That email and password don't match. You can log in with an emailed code instead." }, 401);
    if (!EMAIL_RE.test(email) || !password) return bad();
    if (!(await h.quota(env.DB, "sublease-login:" + ip + ":" + day, 30, Date.now() + 86400000))) return json({ error: "Too many attempts. Try again tomorrow." }, 429);
    const acct = await env.DB.prepare("SELECT * FROM sublease_accounts WHERE email=?").bind(email).first().catch(() => null);
    if (acct?.locked_until && acct.locked_until > now) return json({ error: "Too many wrong passwords. Wait 15 minutes, or log in with an emailed code." }, 429);
    const ok = acct && (await pwHash(password, acct.pw_salt, acct.iterations)) === acct.pw_hash;
    if (!ok) {
      if (acct) {
        const failed = acct.failed + 1;
        await env.DB.prepare("UPDATE sublease_accounts SET failed=?, locked_until=? WHERE email=?").bind(failed >= 5 ? 0 : failed, failed >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null, email).run().catch(() => null);
      }
      return bad();
    }
    await env.DB.prepare("UPDATE sublease_accounts SET failed=0, locked_until=NULL WHERE email=?").bind(email).run().catch(() => null);
    await bump(env, "login_password");
    return json(await newSession(env, h, email, now));
  }
  if (path === "/api/sublease/account/code" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const email = clean(raw.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) return json({ error: "Enter the email you used for your listing." }, 400);
    if (!(await h.quota(env.DB, "sublease-code:" + ip + ":" + day, 10, Date.now() + 86400000)) || !(await h.quota(env.DB, "sublease-code-e:" + email + ":" + day, 5, Date.now() + 86400000)))
      return json({ error: "Too many code requests. Try again tomorrow." }, 429);
    const has = await env.DB.prepare("SELECT 1 x FROM sublease_listings WHERE owner_email=? LIMIT 1").bind(email).first().catch(() => null);
    if (has) {
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
      await env.DB.prepare("INSERT INTO sublease_login_codes (email,code_hash,expires_at,tries) VALUES (?,?,?,0) ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash, expires_at=excluded.expires_at, tries=0")
        .bind(email, await h.digest(email + ":" + code), new Date(Date.now() + 15 * 60000).toISOString()).run();
      await sendStudent(h, email, "Your War Room sign-in code: " + code, ["Your sign-in code is " + code + ". It works for 15 minutes.", "If you didn't ask for this, you can ignore this email."], "Go to sign in", SITE(env) + "/sublease-manage.html");
    }
    return json({ ok: true }); // same answer whether or not the email has a listing
  }
  if (path === "/api/sublease/account/verify" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const email = clean(raw.email, 254).toLowerCase(),
      code = clean(raw.code, 10).replace(/\s/g, "");
    const bad = () => json({ error: "That code didn't work. Check it, or ask for a new one." }, 400);
    if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) return bad();
    const row = await env.DB.prepare("SELECT * FROM sublease_login_codes WHERE email=?").bind(email).first().catch(() => null);
    if (!row || row.expires_at < now || row.tries >= 5) return bad();
    if ((await h.digest(email + ":" + code)) !== row.code_hash) {
      await env.DB.prepare("UPDATE sublease_login_codes SET tries=tries+1 WHERE email=?").bind(email).run().catch(() => null);
      return bad();
    }
    await env.DB.prepare("DELETE FROM sublease_login_codes WHERE email=?").bind(email).run().catch(() => null);
    if (raw.newPassword !== undefined && raw.newPassword !== "") {
      if (!PW_OK(raw.newPassword)) return json({ error: "Choose a password with at least 8 characters." }, 400);
      const salt = rand(16);
      await env.DB.prepare("INSERT INTO sublease_accounts (email,pw_hash,pw_salt,iterations,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET pw_hash=excluded.pw_hash, pw_salt=excluded.pw_salt, iterations=excluded.iterations, failed=0, locked_until=NULL, updated_at=excluded.updated_at")
        .bind(email, await pwHash(raw.newPassword, salt), salt, PW_ITER, now, now).run();
    }
    await bump(env, "login_code");
    return json(await newSession(env, h, email, now));
  }
  if (path === "/api/sublease/account/password" && request.method === "POST") {
    // A signed-in student sets or changes their password. Needs the dashboard token for one of their listings.
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const row = await ownerRow(request, env, h, clean(raw.id, 12));
    if (!row) return json({ error: "Please sign in again." }, 401);
    if (!PW_OK(raw.password)) return json({ error: "Choose a password with at least 8 characters." }, 400);
    const email = String(row.owner_email).toLowerCase(),
      salt = rand(16);
    await env.DB.prepare("INSERT INTO sublease_accounts (email,pw_hash,pw_salt,iterations,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET pw_hash=excluded.pw_hash, pw_salt=excluded.pw_salt, iterations=excluded.iterations, failed=0, locked_until=NULL, updated_at=excluded.updated_at")
      .bind(email, await pwHash(raw.password, salt), salt, PW_ITER, now, now).run();
    return json({ ok: true });
  }
  if (path === "/api/sublease/account/status" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const row = await ownerRow(request, env, h, clean(raw.id, 12));
    if (!row) return json({ error: "Please sign in again." }, 401);
    const a = await env.DB.prepare("SELECT 1 x FROM sublease_accounts WHERE email=?").bind(String(row.owner_email).toLowerCase()).first().catch(() => null);
    return json({ hasPassword: !!a });
  }
  if (path === "/api/sublease/account/logout" && request.method === "POST") {
    // Ends this browser's sign-in session (the "s_" token). Private-link tokens are unaffected.
    const token = request.headers.get("x-manage-token") || "";
    if (token.startsWith("s_")) await env.DB.prepare("DELETE FROM sublease_sessions WHERE token_hash=?").bind(await h.digest(token)).run().catch(() => null);
    return json({ ok: true });
  }

  if (path === "/api/sublease/signin" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request).catch(() => ({}));
    const email = clean(raw.email, 254).toLowerCase();
    if (!EMAIL_RE.test(email)) return json({ error: "Enter the email you used for your listing." }, 400);
    if (!(await h.quota(env.DB, "sublease-signin:" + ip + ":" + day, 8, Date.now() + 86400000)) || !(await h.quota(env.DB, "sublease-signin-e:" + email + ":" + day, 4, Date.now() + 86400000)))
      return json({ error: "Too many sign-in requests. Try again tomorrow." }, 429);
    const origin = SITE(env);
    const { results: rows } = await env.DB.prepare("SELECT id, json_extract(data_json,'$.title') title FROM sublease_listings WHERE owner_email=? ORDER BY created_at DESC LIMIT 5").bind(email).all();
    const links = [];
    for (const r of rows) {
      const token = rand(24);
      await env.DB.prepare("UPDATE sublease_listings SET token_hash=? WHERE id=?").bind(await h.digest(token), r.id).run();
      links.push({ title: r.title, url: origin + "/sublease-manage.html#" + r.id + "." + token });
    }
    let emailed = false,
      found = links.length > 0;
    if (links.length) {
      emailed = await sendStudent(h, email, "Your Sublease War Room sign-in link", ["Here is your private link to your Sublease War Room" + (links.length > 1 ? " (your most recent listing first; the others are below)." : "."), "Anyone with this link can open your dashboard, so don't forward it. Opening a new link signs out older ones.", ...links.slice(1).map((l) => l.title + ": " + l.url)], "Open my Sublease War Room", links[0].url);
    } else {
      const it = await env.DB.prepare("SELECT i.code FROM sublease_intents i JOIN sublease_credits c ON c.code=i.code WHERE i.email=? AND c.listing_id IS NULL ORDER BY i.created_at DESC LIMIT 1").bind(email).first();
      if (it) found = true;
      if (it) emailed = await sendStudent(h, email, "Finish your Sublease War Room listing", ["Your payment is in and your form is ready."], "Finish my listing", origin + "/sublease-war-room.html?code=" + it.code + "#start");
    }
    if (found && !emailed)
      await h.notify?.("Sublease War Room sign-in request (email could not be sent)", "A student asked for a sign-in link: " + email + (links.length ? "\n\nSend them this link:\n" + links[0].url : "\n\nNo listing found for that email."));
    await bump(env, "signin_request");
    return json({ ok: true });
  }

  // Admin: list and activate (after payment is confirmed).
  if (path.startsWith("/api/admin/sublease")) {
    if (!(await h.authorize(request, env)))
      return json({ error: "Private access key required." }, 401, {
        "www-authenticate": "Bearer",
      });
    if (path === "/api/admin/sublease/list" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT id,status,market_name,owner_email,created_at,paid_at,expires_at,json_extract(data_json,'$.title') title FROM sublease_listings ORDER BY created_at DESC LIMIT 100",
      ).all();
      return json({ items: results });
    }
    if (path === "/api/admin/sublease/outside") {
      try {
        if (request.method === "GET") return json({ items: await teamPosts(env) });
        if (request.method === "POST") return json(await teamAction(env, await h.readJson(request)));
      } catch (e) { return json({ error: e.status ? e.message : "Something went wrong." }, e.status || 500); }
    }
    if (path === "/api/admin/sublease/todo" && request.method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT l.id,l.market_name market,l.owner_email email,l.created_at created,json_extract(l.data_json,'$.title') title,json_extract(l.data_json,'$.rent') rent,b.groups,b.pages,p.sites FROM sublease_listings l LEFT JOIN sublease_boost b ON b.listing_id=l.id LEFT JOIN sublease_picks p ON p.listing_id=l.id WHERE l.status='live' AND (l.expires_at IS NULL OR l.expires_at>?) ORDER BY l.created_at DESC LIMIT 300",
      ).bind(now).all();
      return json({ items: results.map((r) => { let sites = []; try { sites = JSON.parse(r.sites || "[]"); } catch {} return { ...r, groups: r.groups || 0, pages: r.pages || 0, sites }; }) });
    }
    if (path === "/api/admin/sublease/stats" && request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT day,name,n FROM sublease_events WHERE day >= date('now','-30 day') ORDER BY day DESC").all();
      const byDay = {};
      for (const r of results) (byDay[r.day] ||= {})[r.name] = r.n;
      return json({ events: EVENTS, days: byDay });
    }
    if (path === "/api/admin/sublease/activate" && request.method === "POST") {
      const body = await h.readJson(request);
      const id = clean(body.id, 12);
      if (!ID.test(id)) return json({ error: "Invalid listing id." }, 400);
      const expires = new Date(Date.now() + LIVE_DAYS * 86400000).toISOString();
      const r = await env.DB.prepare(
        "UPDATE sublease_listings SET tier='paid', status='live', paid_at=COALESCE(paid_at,?), expires_at=?, updated_at=? WHERE id=?",
      )
        .bind(now, expires, now, id)
        .run();
      return json({ ok: r.meta.changes === 1, expiresAt: expires });
    }
    if (path === "/api/admin/sublease/boost" && request.method === "POST") {
      const body = await h.readJson(request);
      const id = clean(body.id, 12);
      // Marking our pages alone must not wipe the group count already saved.
      const prev = await env.DB.prepare("SELECT groups FROM sublease_boost WHERE listing_id=?").bind(id).first().catch(() => null);
      const n = body.groups === undefined ? prev?.groups || 0 : Math.max(0, Math.min(500, parseInt(body.groups, 10) || 0));
      if (!ID.test(id)) return json({ error: "Invalid listing id." }, 400);
      await env.DB.prepare("INSERT INTO sublease_boost (listing_id,groups,last_at,note) VALUES (?,?,?,?) ON CONFLICT(listing_id) DO UPDATE SET groups=excluded.groups, last_at=excluded.last_at, note=excluded.note").bind(id, n, now, clean(body.note, 120)).run();
      if (body.pages !== undefined) await env.DB.prepare("UPDATE sublease_boost SET pages=? WHERE listing_id=?").bind(body.pages ? 1 : 0, id).run();
      return json({ ok: true, groups: n });
    }
    return json({ error: "Endpoint not found." }, 404);
  }

  const om = path.match(/^\/api\/sublease\/outside\/photo\/([0-9a-f-]{36})$/);
  if (om && request.method === "GET") {
    const data = await postPhoto(env, om[1]);
    if (!data) return new Response("Not found", { status: 404 });
    return new Response(Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0)), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600" } });
  }

  // Public photo
  let m = path.match(/^\/api\/sublease\/photo\/([a-z0-9]{12})\/(\d)$/);
  if (m && request.method === "GET") {
    const row = await env.DB.prepare(
      "SELECT p.data FROM sublease_photos p JOIN sublease_listings l ON l.id=p.listing_id WHERE p.listing_id=? AND p.n=? AND l.status IN ('live','filled','paused','expired')",
    )
      .bind(m[1], Number(m[2]))
      .first();
    if (!row) return new Response("Not found", { status: 404 });
    const bin = Uint8Array.from(atob(row.data.split(",")[1]), (c) => c.charCodeAt(0));
    return new Response(bin, {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=3600",
      },
    });
  }

  // Student-created markets (schools we did not list). A market stays once created; n counts live listings.
  if (path === "/api/sublease/markets" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT market, MAX(market_name) name, MAX(json_extract(data_json,'$.school')) school, SUM(CASE WHEN status='live' AND (expires_at IS NULL OR expires_at > ?) THEN 1 ELSE 0 END) n FROM sublease_listings WHERE status IN ('live','filled','paused','expired') AND market LIKE 'c-%' GROUP BY market ORDER BY name LIMIT 200",
    ).bind(now).all();
    return json({ items: results.map((r) => ({ id: r.market, name: r.name, school: r.school, n: r.n })) });
  }

  // Live listing count per market, for the app's city finder.
  if (path === "/api/sublease/market-counts" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT market, MAX(market_name) name, MAX(json_extract(data_json,'$.school')) school, COUNT(*) n FROM sublease_listings WHERE status='live' AND (expires_at IS NULL OR expires_at > ?) GROUP BY market ORDER BY n DESC LIMIT 400",
    ).bind(now).all();
    return json({ items: results.map((r) => ({ id: r.market, name: r.name, school: r.school, n: r.n })) });
  }

  // Printable / shareable flyer for one live listing (LeaseEscape branded).
  const fm = path.match(/^\/api\/sublease\/flyer\/([A-Za-z0-9_-]{6,40})$/);
  if (fm && request.method === "GET") {
    const row = await env.DB.prepare("SELECT * FROM sublease_listings WHERE id=? AND status='live' AND (expires_at IS NULL OR expires_at > ?)").bind(fm[1], now).first();
    if (!row) return new Response("This listing is no longer available.", { status: 404, headers: { "content-type": "text/plain" } });
    const d = JSON.parse(row.data_json || "{}");
    const site = SITE(env);
    const fmt = (v) => { const t = Date.parse(v); return t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : ""; };
    const FREE = { week: "1 week free", half: "Half a month free", month: "First month free", twomonths: "2 months free" };
    const perks = [FREE[d.incentiveFree], d.incentiveFee === "covered" ? "Signing fee covered" : d.incentiveFee === "split" ? "Signing fee split" : "", d.incentiveOther].filter(Boolean);
    const nPhotos = Math.min(Number((await env.DB.prepare("SELECT COUNT(*) n FROM sublease_photos WHERE listing_id=?").bind(row.id).first())?.n) || 0, 4);
    const imgs = Array.from({ length: Math.max(nPhotos, 1) }, (_, i) => site + "/api/sublease/photo/" + row.id + "/" + i);
    const sty = new URL(request.url).searchParams.get("s");
    // Themes: page bg, poster bg, ink, accent, accent text, band bg, band ink
    const THEMES = {
      navy: { bg: "#0B1030", paper: "#0B1030", ink: "#FFFFFF", sub: "#B8C2F0", acc: "#FF8A2B", accInk: "#0B1030", band: "linear-gradient(90deg,#FF9A3C,#FF6A1A)", bandInk: "#FFFFFF", chip: "#FFFFFF1F", line: "#FFFFFF2A", cta: "linear-gradient(135deg,#2442FF,#00B7E8)", ctaInk: "#fff", kick: "#8BE9FF" },
      orange: { bg: "#FF6A1A", paper: "#FFF7EF", ink: "#2A1305", sub: "#7A4A2A", acc: "#0B1030", accInk: "#FFFFFF", band: "#0B1030", bandInk: "#FFD9B8", chip: "#FFE3CC", line: "#F3D4BC", cta: "#0B1030", ctaInk: "#fff", kick: "#C2410C" },
      clean: { bg: "#EEF1FB", paper: "#FFFFFF", ink: "#0B1030", sub: "#4A5280", acc: "#2442FF", accInk: "#FFFFFF", band: "linear-gradient(90deg,#2442FF,#00B7E8)", bandInk: "#FFFFFF", chip: "#EEF1FB", line: "#E4E8F7", cta: "#0B1030", ctaInk: "#fff", kick: "#2442FF" },
      pop: { bg: "#FFE14D", paper: "#FFFFFF", ink: "#111111", sub: "#444444", acc: "#111111", accInk: "#FFE14D", band: "#111111", bandInk: "#FFE14D", chip: "#FFF4B8", line: "#111111", cta: "#FF3B30", ctaInk: "#fff", kick: "#FF3B30" },
    };
    const T = THEMES[sty] || THEMES.navy;
    const title = htmlEsc(d.title || "Sublease"), where = htmlEsc([d.area, row.market_name].filter(Boolean).join(" · "));
    const beds = d.bedrooms ? d.bedrooms + " bed" : "", baths = d.bathrooms ? d.bathrooms + " bath" : "";
    const startT = Date.parse(d.startDate), daysTo = startT ? Math.ceil((startT - Date.now()) / 86400000) : null;
    const urgent = daysTo !== null && daysTo > 0 && daysTo <= 45 ? "Move in " + fmt(d.startDate) + ". Only " + daysTo + " day" + (daysTo === 1 ? "" : "s") + " away." : daysTo !== null && daysTo <= 0 ? "Available now. Move in this week." : "Available " + (fmt(d.startDate) || "soon") + ". Message today to hold it.";
    const headline = perks[0] ? perks[0].toUpperCase() : "TAKE OVER MY LEASE";
    const kick = perks[0] ? "Move-in deal" : "Sublease for rent";
    const desc = htmlEsc(String(d.description || "").replace(/\s+/g, " ").slice(0, 260)) + (String(d.description || "").length > 260 ? "…" : "");
    const facts = [beds, baths, d.furnished === "yes" ? "Furnished" : "", d.utilities === "all" ? "Utilities included" : d.utilities === "some" ? "Some utilities included" : ""].filter(Boolean);
    const link = site + "/sublease-listing.html?id=" + row.id;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · LeaseEscape</title>
<meta property="og:title" content="${htmlEsc(perks[0] ? perks[0] + ": " : "")}${title} · $${Number(d.rent) || ""}/mo"><meta property="og:description" content="${where}. ${htmlEsc(urgent)}"><meta property="og:image" content="${htmlEsc(imgs[0])}"><meta name="robots" content="noindex">
<style>*{box-sizing:border-box}body{margin:0;background:${T.bg};font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:${T.ink};display:flex;justify-content:center;padding:20px}
.f{width:100%;max-width:520px;background:${T.paper};border-radius:26px;overflow:hidden;box-shadow:0 22px 60px #0006;${sty === "pop" ? "border:4px solid #111;" : ""}}
.top{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;font-weight:800;letter-spacing:.4px;font-size:14px;color:${T.ink}}
.top i{font-style:normal;color:${T.kick};font-weight:700;font-size:12px;letter-spacing:1.2px;text-transform:uppercase}
.hero{position:relative}.hero .big{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}.ph{background:${T.band};min-height:120px;aspect-ratio:16/7 !important}
.badge{position:absolute;right:14px;bottom:-26px;background:${T.acc};color:${T.accInk};border-radius:20px;padding:10px 18px;text-align:right;box-shadow:0 10px 24px #0004;transform:rotate(-2deg)}
.badge b{display:block;font-size:40px;line-height:1;font-weight:900}.badge span{font-size:13px;font-weight:700;opacity:.9}
.th{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;margin-top:3px}.th img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block}
.band{background:${T.band};color:${T.bandInk};padding:20px 20px 16px;margin-top:${nPhotos > 1 ? "0" : "0"}}
.band small{display:block;font-size:12px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;opacity:.85;margin-bottom:4px}
.band h2{margin:0;font-size:${perks[0] && perks[0].length > 16 ? "30" : "36"}px;line-height:1.02;font-weight:900;letter-spacing:-.5px;max-width:62%}
.b{padding:20px 20px 18px}h1{font-size:23px;line-height:1.15;margin:0 0 6px;font-weight:800;letter-spacing:-.3px}
.where{color:${T.sub};font-size:15px;margin:0 0 12px}
.facts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}.facts b{background:${T.chip};border:1px solid ${T.line};border-radius:999px;padding:6px 12px;font-size:13.5px;font-weight:700}
.desc{color:${T.sub};font-size:15px;line-height:1.5;margin:0 0 14px}
.perks{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}.perks b{background:${T.acc};color:${T.accInk};border-radius:10px;padding:7px 12px;font-size:13.5px;font-weight:800}
.dates{border:2px dashed ${T.line};border-radius:14px;padding:11px 14px;font-size:14.5px;font-weight:700;margin-bottom:14px}
.urg{display:flex;gap:10px;align-items:center;background:${T.chip};border-left:5px solid ${T.acc};border-radius:10px;padding:11px 14px;font-size:14.5px;font-weight:800;margin-bottom:16px}
.cta{background:${T.cta};color:${T.ctaInk};border-radius:16px;padding:17px;text-align:center;font-weight:900;font-size:19px;text-decoration:none;display:block;letter-spacing:.2px}
.url{text-align:center;color:${T.sub};font-size:12.5px;margin-top:10px;word-break:break-all}
.fine{text-align:center;color:${T.sub};font-size:12px;margin-top:6px;opacity:.85}
@media print{body{background:#fff;padding:0}.f{box-shadow:none;border-radius:0;max-width:none}}</style></head><body><div class="f">
<div class="top"><span>LeaseEscape</span><i>${htmlEsc(kick)}</i></div>
<div class="hero">${nPhotos ? '<img class="big" src="' + htmlEsc(imgs[0]) + '" alt="">' : '<div class="big ph"></div>'}<div class="badge"><b>$${Number(d.rent) || "—"}</b><span>per month</span></div></div>
${nPhotos > 1 ? '<div class="th">' + imgs.slice(1, 4).map((u) => '<img src="' + htmlEsc(u) + '" alt="">').join("") + "</div>" : ""}
<div class="band"><h2>${htmlEsc(headline)}</h2></div>
<div class="b"><h1>${title}</h1><p class="where">${where}</p>
${facts.length ? '<div class="facts">' + facts.map((x) => "<b>" + htmlEsc(x) + "</b>").join("") + "</div>" : ""}
${desc ? '<p class="desc">' + desc + "</p>" : ""}
${perks.length > 1 ? '<div class="perks">' + perks.slice(1).map((x) => "<b>+ " + htmlEsc(x) + "</b>").join("") + "</div>" : ""}
<div class="dates">${htmlEsc(fmt(d.startDate))} to ${htmlEsc(fmt(d.endDate))}</div>
<div class="urg">${htmlEsc(urgent)}</div>
<a class="cta" href="${htmlEsc(link)}">Message me now to claim it</a>
<div class="url">${htmlEsc(link)}</div>
<div class="fine">Landlord approval and a written agreement before any money moves.</div></div></div></body></html>`;
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
  }

  // Public browse
  // "Tell me when a place goes up in my city": one email when the first live listing appears there.
  if (path === "/api/sublease/watch" && request.method === "POST") {
    const raw = await h.readJson(request);
    const email = clean(raw.email, 254).toLowerCase(), market = clean(raw.market, 60).toLowerCase();
    if (!EMAIL.test(email)) return json({ error: "Enter a valid email address." }, 400);
    if (!MARKET.test(market)) return json({ error: "Choose a city." }, 400);
    if (!(await h.quota(env.DB, "sublease-watch:" + ip + ":" + day, 10, Date.now() + 86400000))) return json({ error: "Too many requests. Try tomorrow." }, 429);
    await env.DB.prepare("INSERT INTO sublease_watch (email,market,market_name,created_at) VALUES (?,?,?,?) ON CONFLICT(email,market) DO UPDATE SET notified_at=NULL").bind(email, market, clean(raw.marketName, 150), new Date().toISOString()).run();
    return json({ ok: true });
  }

  if (path === "/api/sublease/listings" && request.method === "GET") {
    const market = clean(new URL(request.url).searchParams.get("market") || "", 60);
    const args = [now];
    let sql =
      "SELECT * FROM sublease_listings WHERE status='live' AND (expires_at IS NULL OR expires_at > ?)";
    if (market) {
      if (!MARKET.test(market)) return json({ error: "Invalid market." }, 400);
      sql += " AND market=?";
      args.push(market);
    }
    sql += " ORDER BY created_at DESC LIMIT 60";
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    const counts = await photoCounts(env, results.map((r) => r.id));
    return json({ items: results.map((r) => publicListing(r, counts[r.id] || 0)) });
  }

  m = path.match(/^\/api\/sublease\/listings\/([a-z0-9]{12})$/);
  if (m && request.method === "GET") {
    const row = await env.DB.prepare(
      "SELECT * FROM sublease_listings WHERE id=? AND (status='filled' OR (status='live' AND (expires_at IS NULL OR expires_at > ?)))",
    )
      .bind(m[1], now)
      .first();
    if (!row) return json({ error: "That listing is no longer available." }, 404);
    await env.DB.prepare("UPDATE sublease_listings SET views=views+1 WHERE id=?").bind(row.id).run().catch(() => {});
    const counts = await photoCounts(env, [row.id]);
    return json({ listing: publicListing(row, counts[row.id] || 0) });
  }

  m = path.match(/^\/api\/sublease\/credit\/([a-z0-9]{12})$/);
  if (m && request.method === "GET") {
    const c = await env.DB.prepare("SELECT listing_id FROM sublease_credits WHERE code=?").bind(m[1]).first();
    return json({ paid: !!c, used: !!(c && c.listing_id) });
  }

  // Everything below mutates or reads private data.
  if (path === "/api/sublease/listings" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Send this from the Sublease War Room." }, 403);
    const raw = await h.readJson(request);
    if (typeof raw.website === "string" && raw.website.trim())
      return json({ error: "We could not accept that request." }, 400);
    const { data, photos } = validateListing(raw);
    if (!(await h.quota(env.DB, "sublease-new:" + ip + ":" + day, 6, Date.now() + 86400000)))
      return json({ error: "Too many listings from this connection today." }, 429);
    const id = slugId(),
      token = rand(24);
    let paidCredit = null,
      payCode = null;
    if (typeof raw.payCode === "string" && raw.payCode) {
      if (!ID.test(raw.payCode)) throw fail("That payment code is not valid.");
      const used = await env.DB.prepare("SELECT 1 x FROM sublease_listings WHERE pay_code=? OR id=?").bind(raw.payCode, raw.payCode).first();
      if (used) throw fail("That payment was already used.", 409);
      const c = await env.DB.prepare("SELECT txn_id, listing_id FROM sublease_credits WHERE code=?").bind(raw.payCode).first();
      if (c && c.listing_id) throw fail("That payment was already used.", 409);
      if (c) {
        const claim = await env.DB.prepare("UPDATE sublease_credits SET listing_id=? WHERE code=? AND listing_id IS NULL").bind(id, raw.payCode).run();
        if (claim?.meta?.changes !== 1) throw fail("That payment was already used.", 409);
        paidCredit = c;
      } else {
        payCode = raw.payCode; // payment still being confirmed: the listing goes live the moment it is
      }
    }
    // Free tier: no payment code, the student chose "list for free". Live right away for FREE_DAYS; paying later upgrades it.
    const isFree = raw.free === true && !paidCredit && !payCode;
    if (isFree) {
      const open = await env.DB.prepare("SELECT COUNT(*) n FROM sublease_listings WHERE owner_email=? AND tier='free' AND status='live' AND expires_at > ?").bind(data.ownerEmail, now).first().catch(() => null);
      if ((open?.n || 0) >= 2) throw fail("You already have free listings live. Upgrade one to the War Room, or wait until one ends.", 409);
    }
    const expiresAt = paidCredit ? new Date(Date.now() + LIVE_DAYS * 86400000).toISOString() : isFree ? new Date(Date.now() + FREE_DAYS * 86400000).toISOString() : null;
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO sublease_listings (id,token_hash,status,market,market_name,owner_email,data_json,created_at,updated_at,expires_at,tier) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(id, await h.digest(token), paidCredit || isFree ? "live" : "pending_payment", data.market, data.marketName, data.ownerEmail, JSON.stringify(data), now, now, expiresAt, isFree ? "free" : "paid"),
      ...(paidCredit ? [env.DB.prepare("UPDATE sublease_listings SET paid_at=?, txn_id=? WHERE id=?").bind(now, paidCredit.txn_id, id)] : payCode ? [env.DB.prepare("UPDATE sublease_listings SET pay_code=? WHERE id=?").bind(payCode, id)] : []),
      ...photos.map((p, i) =>
        env.DB.prepare("INSERT INTO sublease_photos (listing_id,n,data) VALUES (?,?,?)").bind(id, i, p),
      ),
    ]);
    await h.notify?.(
      (data.market.startsWith("c-") ? "NEW MARKET: " : "") + (isFree ? "New FREE listing — " : "New Sublease War Room listing — ") + data.marketName + " (" + id + ")",
      "A student created a listing.\nReference: " + id + "\nMarket: " + data.marketName + "\nTitle: " + data.title + "\nRent: $" + data.rent + "/mo\nOwner: " + data.ownerName + " <" + data.ownerEmail + ">" + (isFree ? "\n\nFREE listing. It is live on the site for " + FREE_DAYS + " days. No Facebook page post and no War Room unless they upgrade.\n" + SITE(env) + "/sublease-listing.html?id=" + id : paidCredit ? "\n\nPaid in advance. It is live for " + LIVE_DAYS + " days." : "\n\nIt is waiting for the student to choose a plan and pay ($15 Post or $39.99 War Room). When you see that payment in PayPal with item number " + (payCode ? payCode + " or " + id : id) + ", tap this link, then the button, to put it live:\n" + (await unlockUrl(env, payCode || id))),
    );
    if (paidCredit) await shareAlert(env, h, id);
    const manageUrl = SITE(env) + "/sublease-manage.html#" + id + "." + token;
    const emailed = await sendStudent(
      h,
      data.ownerEmail,
      isFree ? "Your free listing is live" : paidCredit ? "Your Sublease War Room is live" : "Your listing is saved: choose a plan to publish it",
      isFree ? ["Your free listing is live on the AstroPro Student Resource Center for " + FREE_DAYS + " days. Students can message you through the listing page, and you get an email each time.", "Want more eyes on it? Upgrade to the Sublease War Room and we post your listing from our AstroPro Facebook page into the student groups near your campus, and open your 30-day sublease strategy, landlord management and 22 other platforms. You can upgrade any time from your dashboard.", "This is your private link. Keep this email, because it's how you get back in. To get back in on any device, go to " + SITE(env) + "/sublease-manage.html, enter this email and we send you a fresh link. No password needed."] : [paidCredit ? "Your listing is live and your dashboard is ready. Your ready-to-post ads, platform checklist and message inbox are all inside." : "Your listing is saved but not live yet. Choose a plan to publish it: Post, where we put it live on the AstroPro Student Resource Center and post it on our main Facebook page and in the student groups we have access to in your city, or the War Room, which adds your full marketing toolkit. It goes live the moment your payment is confirmed.", "This is your private link. Keep this email, because it's how you get back in. To get back in on any device, go to " + SITE(env) + "/sublease-manage.html, enter this email and we send you a fresh link. No password needed."],
      isFree ? "Open my dashboard" : paidCredit ? "Open my Sublease War Room" : "Choose my plan",
      paidCredit || isFree ? manageUrl : SITE(env) + "/sublease-upgrade.html#" + id + "." + token,
    );
    return json({ ok: true, id, manageToken: token, live: !!paidCredit || isFree, free: isFree, emailed }, 201);
  }

  if (path === "/api/sublease/nudge-off") {
    const q = new URL(request.url).searchParams;
    const id = clean(q.get("id"), 20), t = clean(q.get("t"), 64);
    const pg = (a, b, form) => new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 20px;color:#172447"><h2>' + htmlEsc(a) + "</h2><p>" + htmlEsc(b) + "</p>" + (form || "") + "</body>", { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    if (!ID.test(id) || !t || t !== (await hmacTok(env, "nudge:" + id))) return pg("Link not valid", "This link is wrong or expired.");
    if (request.method === "POST") {
      await env.DB.prepare("INSERT INTO sublease_nudge (listing_id,off) VALUES (?,1) ON CONFLICT(listing_id) DO UPDATE SET off=1").bind(id).run();
      return pg("Daily reminders are off", "You can turn them back on any time from My Listing in your Command Center.");
    }
    return pg("Stop the daily reminder emails?", "We send a short daily list of what to do next on your sublease. Tap below to stop them.", '<form method="post"><button style="background:#E77B25;color:#fff;border:0;padding:12px 22px;border-radius:8px;font-weight:700;font-size:15px">Stop daily reminders</button></form>');
  }

  if (path === "/api/sublease/landlord-stop") {
    const q = new URL(request.url).searchParams;
    const id = clean(q.get("id"), 20),
      t = clean(q.get("t"), 64);
    const pg = (a, b, form) => new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 20px;color:#172447"><h2>' + htmlEsc(a) + "</h2><p>" + htmlEsc(b) + "</p>" + (form || ""), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    if (!ID.test(id) || !t || t !== (await hmacTok(env, "ll:" + id))) return pg("Link not valid", "This link is wrong or expired.");
    if (request.method === "POST") {
      await env.DB.prepare("UPDATE sublease_landlord SET active=0 WHERE listing_id=?").bind(id).run();
      return pg("Stopped", "You won't get any more of these weekly emails. Sorry for the bother.");
    }
    return pg("Stop these weekly emails?", "A tenant asked us to send you a short weekly check-in about their relet. Tap below to stop them.", '<form method="post"><button style="background:#E77B25;color:#fff;border:0;padding:12px 22px;border-radius:8px;font-size:15px;font-weight:700">Stop the emails</button></form>');
  }

  if (path === "/api/sublease/share" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Not allowed." }, 403);
    const raw = await h.readJson(request);
    if (typeof raw.id !== "string" || !ID.test(raw.id)) return json({ ok: false });
    if (!(await h.quota(env.DB, "sublease-share:" + ip + ":" + raw.id, 20, Date.now() + 86400000))) return json({ ok: true });
    await env.DB.prepare("UPDATE sublease_listings SET shares=shares+1 WHERE id=? AND status='live'").bind(raw.id).run().catch(() => null);
    return json({ ok: true });
  }

  if (path === "/api/sublease/leads" && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Send this from the listing page." }, 403);
    const raw = await h.readJson(request);
    if (typeof raw.website === "string" && raw.website.trim())
      return json({ error: "We could not accept that request." }, 400);
    const lead = validateLead(raw);
    if (!(await h.quota(env.DB, "sublease-lead:" + ip + ":" + day, 15, Date.now() + 86400000)))
      return json({ error: "Too many messages from this connection today." }, 429);
    const live = await env.DB.prepare(
      "SELECT id FROM sublease_listings WHERE id=? AND status='live' AND (expires_at IS NULL OR expires_at > ?)",
    )
      .bind(lead.listingId, now)
      .first();
    if (!live) return json({ error: "That listing is no longer taking messages." }, 404);
    await env.DB.prepare(
      "INSERT INTO sublease_leads (id,listing_id,name,email,phone,message,flagged,created_at) VALUES (?,?,?,?,?,?,?,?)",
    )
      .bind(crypto.randomUUID(), lead.listingId, lead.name, lead.email, lead.phone, lead.message, lead.flagged, now)
      .run();
    // Tell the owner right away. Replies go straight to the student who wrote.
    const lrow = await env.DB.prepare("SELECT owner_email, json_extract(data_json,'$.title') title FROM sublease_listings WHERE id=?").bind(lead.listingId).first().catch(() => null);
    const site = SITE(env);
    if (lrow?.owner_email) {
      await sendStudent(
        h,
        lrow.owner_email,
        "New message about your listing: " + String(lrow.title || "your place").slice(0, 70),
        [
          lead.name + " wrote:",
          lead.message,
          "Reply to this email to answer them directly (" + lead.email + (lead.phone ? ", " + lead.phone : "") + ").",
          ...(lead.flagged ? ["Careful: this message uses wording common in rental scams. Don't send money or keys, and meet in person first."] : []),
        ],
        "Open my Sublease War Room",
        site + "/sublease-manage.html",
        { replyTo: lead.email },
      );
    }
    await sendStudent(h, lead.email, "We sent your message", ["Your message about \"" + String(lrow?.title || "the listing").slice(0, 80) + "\" is on its way to the student.", "They'll reply to " + lead.email + ". Meanwhile, never send a deposit or rent before you've seen the place and the landlord has approved."], "Browse more places", site + "/sublease-listings.html");
    return json({ ok: true }, 201);
  }

  m = path.match(/^\/api\/sublease\/manage\/([a-z0-9]{12})$/);
  if (m && request.method === "GET") {
    const row = await ownerRow(request, env, h, m[1]);
    if (!row) return json({ error: "That management link is not valid." }, 404);
    const counts = await photoCounts(env, [row.id]);
    const { results } = await env.DB.prepare(
      "SELECT id,name,email,phone,message,flagged,created_at FROM sublease_leads WHERE listing_id=? ORDER BY created_at DESC LIMIT 200",
    )
      .bind(row.id)
      .all();
    return json({
      listing: publicListing(row, counts[row.id] || 0),
      ownerName: JSON.parse(row.data_json).ownerName,
      ownerEmail: row.owner_email,
      views: row.views || 0,
      landlord: await env.DB.prepare("SELECT landlord_email email, landlord_name name, property, note, active, sent, last_sent lastSent FROM sublease_landlord WHERE listing_id=?").bind(row.id).first().catch(() => null),
      outcome: await env.DB.prepare("SELECT found_via foundVia FROM sublease_outcomes WHERE listing_id=?").bind(row.id).first().catch(() => null),
      progress: await env.DB.prepare("SELECT done FROM sublease_progress WHERE listing_id=?").bind(row.id).first().then((r) => { try { return r ? JSON.parse(r.done) : null; } catch { return null; } }).catch(() => null),
      shares: row.shares || 0,
      nudge: !(await env.DB.prepare("SELECT off FROM sublease_nudge WHERE listing_id=?").bind(row.id).first().then((r) => r && r.off).catch(() => 0)),
      boost: await env.DB.prepare("SELECT groups, last_at lastAt, note FROM sublease_boost WHERE listing_id=?").bind(row.id).first().catch(() => null),
      renewed: !!row.renewed,
      paidAt: row.paid_at,
      tier: row.tier || "paid",
      expiresAt: row.expires_at,
      leads: results,
    });
  }
  if (m && request.method === "POST") {
    if (!h.isSameOrigin(request)) return json({ error: "Send this from your dashboard." }, 403);
    const row = await ownerRow(request, env, h, m[1]);
    if (!row) return json({ error: "That management link is not valid." }, 404);
    const body = await h.readJson(request);
    if (body.action === "delete") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM sublease_leads WHERE listing_id=?").bind(row.id),
        env.DB.prepare("DELETE FROM sublease_progress WHERE listing_id=?").bind(row.id),
        env.DB.prepare("DELETE FROM sublease_picks WHERE listing_id=?").bind(row.id),
        env.DB.prepare("DELETE FROM sublease_photos WHERE listing_id=?").bind(row.id),
        env.DB.prepare("DELETE FROM sublease_listings WHERE id=?").bind(row.id),
      ]);
      return json({ ok: true, deleted: true });
    }
    if (body.action === "outcome") {
      if (row.status !== "filled") throw fail("Mark your listing as filled first.");
      const via = ["astropro", "elsewhere"].includes(body.foundVia) ? body.foundVia : "elsewhere";
      const quote = clean(body.quote, 600);
      await env.DB.prepare("INSERT INTO sublease_outcomes (listing_id,found_via,quote,share_ok,created_at) VALUES (?,?,?,?,?) ON CONFLICT(listing_id) DO UPDATE SET found_via=excluded.found_via, quote=excluded.quote, share_ok=excluded.share_ok")
        .bind(row.id, via, quote, body.shareOk ? 1 : 0, now).run();
      await h.notify?.("Sublease success story: " + (via === "astropro" ? "found through AstroPro" : "found elsewhere"), JSON.parse(row.data_json).ownerName + " <" + row.owner_email + "> filled " + row.id + ".\n\nFound via: " + via + "\nOK to share: " + (body.shareOk ? "yes" : "no") + "\n\n" + (quote || "(no comment)"));
      return json({ ok: true });
    }
    if (body.action === "landlord-send") {
      if (!["live", "paused"].includes(row.status)) throw fail("Your listing needs to be live first.");
      const f = await env.DB.prepare("SELECT * FROM sublease_landlord WHERE listing_id=?").bind(row.id).first();
      if (!f) throw fail("Add your landlord's email first.");
      const subject = clean(body.subject, 150),
        text = String(body.text || "").replace(/\r/g, "").trim().slice(0, 2500);
      if (!subject || text.length < 20) throw fail("Choose a template first.");
      if (!(await h.quota(env.DB, "sublease-llsend:" + row.id + ":" + day, 3, Date.now() + 86400000))) throw fail("You've sent 3 emails to your landlord today. Try again tomorrow.", 429);
      const d = JSON.parse(row.data_json);
      const who = d.ownerName || "A tenant";
      const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#172447;max-width:560px">' + text.split(/\n\n+/).map((l) => "<p>" + htmlEsc(l).replace(/\n/g, "<br>") + "</p>").join("") + '<p style="font-size:12px;color:#667085;border-top:1px solid #e5e2d8;padding-top:10px">Sent by ' + htmlEsc(who) + " using the AstroPro Student Resource Center. Replies go directly to " + htmlEsc(who) + ".</p></div>";
      const ok = !!(await h.mail?.({ to: f.landlord_email, replyTo: row.owner_email, fromName: who + " via AstroPro", subject, text: text + "\n\n--\nSent by " + who + " using the AstroPro Student Resource Center. Replies go directly to " + who + ".", html }).catch(() => false));
      if (!ok) throw fail("We couldn't send that email. Copy it and send it yourself for now.");
      await env.DB.prepare("UPDATE sublease_landlord SET sent=sent+1, last_sent=? WHERE listing_id=?").bind(now, row.id).run();
      return json({ ok: true });
    }
    if (body.action === "nudge") {
      await env.DB.prepare("INSERT INTO sublease_nudge (listing_id,off) VALUES (?,?) ON CONFLICT(listing_id) DO UPDATE SET off=excluded.off").bind(row.id, body.on ? 0 : 1).run();
      return json({ ok: true });
    }
    if (body.action === "landlord-stop") {
      await env.DB.prepare("UPDATE sublease_landlord SET active=0 WHERE listing_id=?").bind(row.id).run();
      return json({ ok: true });
    }
    if (body.action === "landlord") {
      if (!["live", "paused"].includes(row.status)) throw fail("Your listing needs to be live first.");
      const email = clean(body.landlordEmail, 200).toLowerCase();
      if (!EMAIL_RE.test(email)) throw fail("Enter your landlord's email address.");
      if (email === String(row.owner_email).toLowerCase()) throw fail("That's your own email. Enter your landlord's.");
      const cur = await env.DB.prepare("SELECT landlord_email, sent FROM sublease_landlord WHERE listing_id=?").bind(row.id).first();
      const fresh = !cur || cur.landlord_email !== email;
      if (!cur)
        await env.DB.prepare("INSERT INTO sublease_landlord (listing_id,landlord_email,landlord_name,property,note,active,sent,next_at,created_at) VALUES (?,?,?,?,?,1,0,?,?)")
          .bind(row.id, email, clean(body.landlordName, 80), clean(body.property, 120), clean(body.note, 300), now, now).run();
      else
        await env.DB.prepare("UPDATE sublease_landlord SET landlord_email=?, landlord_name=?, property=?, note=?, active=1, sent=?, next_at=? WHERE listing_id=?")
          .bind(email, clean(body.landlordName, 80), clean(body.property, 120), clean(body.note, 300), fresh ? 0 : cur.sent, fresh ? now : (await env.DB.prepare("SELECT next_at FROM sublease_landlord WHERE listing_id=?").bind(row.id).first()).next_at, row.id).run();
      let sentNow = false;
      if (fresh) {
        const f = await env.DB.prepare("SELECT * FROM sublease_landlord WHERE listing_id=?").bind(row.id).first();
        sentNow = await sendLandlord(env, h, f, row, 0);
        const next = new Date(Date.now() + 7 * 86400000).toISOString();
        if (sentNow) await env.DB.prepare("UPDATE sublease_landlord SET sent=1, last_sent=?, next_at=? WHERE listing_id=?").bind(now, next, row.id).run();
        else await env.DB.prepare("UPDATE sublease_landlord SET next_at=? WHERE listing_id=?").bind(now, row.id).run();
      }
      return json({ ok: true, sentNow });
    }
    if (body.action === "progress") {
      const ids = [...new Set((Array.isArray(body.done) ? body.done : []).filter((x) => typeof x === "string" && /^[a-z0-9_-]{1,40}$/.test(x)))].slice(0, 400);
      await env.DB.prepare("INSERT INTO sublease_progress (listing_id,done,updated_at) VALUES (?,?,?) ON CONFLICT(listing_id) DO UPDATE SET done=excluded.done, updated_at=excluded.updated_at").bind(row.id, JSON.stringify(ids), now).run();
      return json({ ok: true });
    }
    if (body.action === "renew") {
      const left = row.expires_at ? new Date(row.expires_at).getTime() - Date.now() : -1;
      if (row.status !== "live" || left <= 0 || left > 7 * 86400000 || row.renewed)
        return json({ error: "Extending isn't available right now." }, 400);
      const exp = new Date(new Date(row.expires_at).getTime() + 30 * 86400000).toISOString();
      await env.DB.prepare("UPDATE sublease_listings SET expires_at=?, renewed=1, renew_sent=0, updated_at=? WHERE id=?").bind(exp, now, row.id).run();
      return json({ ok: true, expiresAt: exp });
    }
    if (body.action === "photos") {
      const photos = Array.isArray(body.photos) ? body.photos.slice(0, 4) : [];
      if (!photos.length) throw fail("Add at least one photo.");
      for (const p of photos)
        if (typeof p !== "string" || !PHOTO.test(p) || p.length > MAX_PHOTO) throw fail("Photos must be JPEG images under about 330 KB each.");
      await env.DB.batch([
        env.DB.prepare("DELETE FROM sublease_photos WHERE listing_id=?").bind(row.id),
        ...photos.map((p, i) => env.DB.prepare("INSERT INTO sublease_photos (listing_id,n,data) VALUES (?,?,?)").bind(row.id, i, p)),
        env.DB.prepare("UPDATE sublease_listings SET updated_at=? WHERE id=?").bind(now, row.id),
      ]);
      return json({ ok: true });
    }
    if (body.action === "edit") {
      const cur = JSON.parse(row.data_json);
      const editable = ["title", "area", "description", "rent", "deposit", "startDate", "endDate", "bedrooms", "bathrooms", "furnished", "utilities", "type"];
      const patch = {};
      for (const k of editable) if (body.fields && k in body.fields) patch[k] = body.fields[k];
      const { data } = validateListing({ ...cur, ...patch }, { keepPhotos: true });
      // market, school, owner and permission stay as first submitted
      const merged = { ...cur, ...Object.fromEntries(editable.map((k) => [k, data[k]])) };
      await env.DB.prepare("UPDATE sublease_listings SET data_json=?, updated_at=? WHERE id=?").bind(JSON.stringify(merged), now, row.id).run();
      return json({ ok: true });
    }
    const next = clean(body.status, 10);
    const ok = { live: ["paused"], paused: ["live"], filled: [] };
    const allowed =
      next === "filled"
        ? ["live", "paused"].includes(row.status)
        : (ok[row.status] || []).includes(next) || false;
    if (!["live", "paused", "filled"].includes(next) || !allowed)
      return json({ error: "That change isn't available right now." }, 400);
    await env.DB.prepare("UPDATE sublease_listings SET status=?, updated_at=? WHERE id=?")
      .bind(next, now, row.id)
      .run();
    if (next === "filled") await h.notify?.("Sublease listing marked FILLED", JSON.parse(row.data_json).ownerName + " marked " + row.id + " (" + row.market_name + ", $" + JSON.parse(row.data_json).rent + "/mo) as filled.");
    return json({ ok: true, status: next });
  }
  return json({ error: "Endpoint not found." }, 404);
}

const htmlEsc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Server-rendered social tags so a shared link shows the listing's photo, title and price on Facebook, texts and chat apps.
export async function listingSharePage(env, id, html, site) {
  if (!/^[a-z0-9]{12}$/.test(id || "") || !env.DB) return null;
  const row = await env.DB.prepare(
    "SELECT id, data_json FROM sublease_listings WHERE id=? AND (status='filled' OR (status='live' AND (expires_at IS NULL OR expires_at > ?)))",
  ).bind(id, new Date().toISOString()).first().catch(() => null);
  if (!row) return null;
  const d = JSON.parse(row.data_json);
  const title = (d.title || "Sublease") + " | $" + Number(d.rent).toLocaleString("en-US") + "/mo near " + (d.school || d.marketName);
  const desc = String(d.description || "").replace(/\s+/g, " ").trim().slice(0, 190) + (String(d.description || "").length > 190 ? "…" : "");
  const url = site + "/sublease-listing.html?id=" + row.id;
  const swap = (re, to) => (html = html.replace(re, () => to));
  swap(/<title>[^<]*<\/title>/, "<title>" + htmlEsc(title) + " — AstroPro</title>");
  swap(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + htmlEsc(desc) + '">');
  swap(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + htmlEsc(url) + '">');
  swap(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + htmlEsc(title) + '">');
  swap(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + htmlEsc(desc) + '">');
  swap(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + htmlEsc(url) + '">');
  swap(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="' + htmlEsc(site + "/api/sublease/photo/" + row.id + "/0") + '">');
  return html;
}

const STATE_NAMES = {AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",DC:"Washington, DC",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",AB:"Alberta",BC:"British Columbia",MB:"Manitoba",NB:"New Brunswick",NL:"Newfoundland and Labrador",NS:"Nova Scotia",NT:"Northwest Territories",ON:"Ontario",PE:"Prince Edward Island",QC:"Quebec",SK:"Saskatchewan",YT:"Yukon"};
const money0 = (n) => "$" + Number(n).toLocaleString("en-US");
const monthYear = (iso) => { try { return new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }); } catch { return ""; } };
const typeWord = { sublease: "sublease", relet: "relet", assignment: "lease takeover" };

// Build a full housing or sublease page for a school that a student added. Real listing data and state rules make each page its own page.
// Returns null when no live listing backs it.
export async function customMarketPage(env, slug, template, kind = "housing") {
  if (!/^[a-z0-9-]{2,58}$/.test(slug)) return null;
  const market = "c-" + slug;
  const row = await env.DB.prepare(
    "SELECT market_name name, json_extract(data_json,'$.school') school FROM sublease_listings WHERE market=? AND status IN ('live','filled','paused','expired') ORDER BY created_at DESC LIMIT 1",
  ).bind(market).first();
  if (!row) return null;
  const place = String(row.name || "");
  const school = String(row.school || row.name || "");
  const city = place.split(",")[0].replace(/\s+[A-Za-z]{2}$/, "").trim();
  const st = (place.match(/[,\s]\s*([A-Za-z]{2})\s*$/) || [, ""])[1].toUpperCase();
  const stName = STATE_NAMES[st] || "";
  let page = template
    .replace('<meta name="robots" content="noindex, nofollow">', '<meta name="robots" content="index, follow">')
    .replace(/Housing research in /g, "Student housing and subleases in ")
    .replace(/sublease-c-tplmarket/g, "sublease-" + slug)
    .replace(/housing-tplmarket|c-tplmarket/g, "c-" + slug)
    .replace(/market-template\.html/g, "housing-" + slug + ".html")
    .replace(/school=TPL_SCHOOL/g, "school=" + encodeURIComponent(school))
    .replace(/TPL_SCHOOL/g, htmlEsc(school))
    .replace(/TPL_PLACE/g, htmlEsc(place))
    .replace(/(Check eligibility, commute, and availability directly with each property\.)( \1)+/g, "$1");
  try {
    const nowIso = new Date().toISOString();
    const { results: ls } = await env.DB.prepare(
      "SELECT id, json_extract(data_json,'$.title') title, json_extract(data_json,'$.rent') rent, json_extract(data_json,'$.bedrooms') beds, json_extract(data_json,'$.type') type, json_extract(data_json,'$.startDate') s, json_extract(data_json,'$.endDate') e FROM sublease_listings WHERE market=? AND status='live' AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 12",
    ).bind(market, nowIso).all();
    const { results: sib } = st
      ? await env.DB.prepare("SELECT DISTINCT market, market_name name FROM sublease_listings WHERE market LIKE 'c-%' AND market<>? AND (market_name LIKE ? OR market_name LIKE ?) AND status IN ('live','filled','paused','expired') LIMIT 8").bind(market, "%, " + st, "% " + st).all()
      : { results: [] };
    const rents = ls.map((l) => Number(l.rent)).filter((n) => n > 0);
    const n = ls.length;
    const where = `${city}${st ? ", " + st : ""}`;
    const types = [...new Set(ls.map((l) => typeWord[l.type]).filter(Boolean))];
    const facts = n
      ? `${n} student listing${n === 1 ? " is" : "s are"} live near ${school} right now${rents.length ? (Math.min(...rents) === Math.max(...rents) ? `, at ${money0(rents[0])} a month` : `, with rents from ${money0(Math.min(...rents))} to ${money0(Math.max(...rents))} a month`) : ""}${types.length ? ` (${types.join(", ")})` : ""}.`
      : `No student listings are live near ${school} right now. Check back soon, or list your own place.`;
    const items = ls.map((l) => `<li><a href="sublease-listing.html?id=${htmlEsc(l.id)}">${htmlEsc(l.title || "Listing")} \u00b7 ${l.rent ? money0(l.rent) + "/mo" : ""}${l.s && l.e ? " \u00b7 " + htmlEsc(monthYear(l.s) + " to " + monthYear(l.e)) : ""}</a></li>`).join("");
    const paras = (stateNotes[st]?.paras || [defaultStateNote(stName || "your state")]).map((p) => `<p>${htmlEsc(p)}</p>`).join("");
    let hub = "";
    if (stName) {
      const file = "student-housing-" + stName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".html";
      try { const r = await env.ASSETS.fetch(new Request("https://assets.local/" + file)); if (r.status === 200) hub = `<li><a href="${file}">All student housing in ${htmlEsc(stName)}</a></li>`; } catch {}
    }
    const sibs = sib.map((x) => `<li><a href="housing-${htmlEsc(String(x.market).slice(2))}.html">Student housing in ${htmlEsc(x.name)}</a></li>`).join("");
    const other = kind === "housing"
      ? `<li><a href="sublease-${slug}.html">Sublease and lease takeover guide for ${htmlEsc(school)}</a></li>`
      : `<li><a href="housing-${slug}.html">Student housing near ${htmlEsc(school)}</a></li>`;
    const q = encodeURIComponent(school);
    const wanted = ["marketplace", "craigslist", "zillow", "zumper", "sublet", "uloop", "reddit", "roomster", "furnished"];
    const plats = platformList({ marketName: place, school }, "").filter((x) => wanted.includes(x.id));
    const ext = (u, t) => `<li><a href="${htmlEsc(u)}" target="_blank" rel="noopener nofollow">${htmlEsc(t)}</a></li>`;
    const findLinks =
      ext("https://www.facebook.com/search/groups/?q=" + encodeURIComponent(school + " housing sublease"), `Facebook housing groups near ${school}`) +
      ext("https://www.google.com/search?q=" + encodeURIComponent(school + " off campus housing office"), `${school} off-campus housing office`) +
      plats.map((x) => ext(x.look, x.lookLabel + " (" + x.name + ")")).join("") +
      `<li><a href="school-resources.html?school=${q}&amp;topic=housing">Campus housing resources for ${htmlEsc(school)}</a></li>`;
    const block = `<section class="wrap prose" id="market-snapshot"><h2>${kind === "housing" ? "Student housing" : "Subleases and lease takeovers"} near ${htmlEsc(school)}: what is available now</h2><p>${htmlEsc(facts)} Listings come from students who are moving out and need someone to take over, so they are often priced to move. Tour in person or on live video, and get the landlord's approval in writing before any money changes hands.</p>${items ? `<ul class="link-grid">${items}</ul>` : ""}<p><a href="sublease-war-room.html?market=${htmlEsc(market)}">List your place near ${htmlEsc(school)}</a> and we will help you reach students in ${htmlEsc(where)}.</p>${stName ? `<h3>${htmlEsc(stName)} renter rules to know</h3>${paras}<p class="source-note">General information, not legal advice.</p>` : ""}<h3>Where students look near ${htmlEsc(school)}</h3><ul class="link-grid">${findLinks}</ul><h3>More to explore</h3><ul class="link-grid">${other}${hub}${sibs}<li><a href="sublease-by-school.html">Sublease pages by school</a></li><li><a href="housing.html">Every student housing market</a></li></ul></section>`;
    const anchor = kind === "housing" ? '<section class="wrap prose" id="local-guide">' : null;
    if (anchor && page.includes(anchor)) page = page.replace(anchor, block + anchor);
    else if (kind !== "housing" && /<section class="wrap prose" id="listings">[\s\S]*?<\/section>/.test(page)) page = page.replace(/(<section class="wrap prose" id="listings">[\s\S]*?<\/section>)/, "$1" + block);
    else page = page.replace("</main>", block + "</main>");
    // Unique title, description and schema for search engines
    const base = SITE(env);
    const file = (kind === "housing" ? "housing-" : "sublease-") + slug + ".html";
    const t1 = kind === "housing" ? `${place} Student Housing Near ${school}` : `${place} Sublease & Lease Takeover Near ${school}`;
    const title = t1.length <= 68 ? t1 : kind === "housing" ? `${place} Student Housing & Subleases` : `${place} Sublease & Lease Takeover for Students`;
    const lead = kind === "housing" ? `Student housing near ${school} in ${where}.` : `Sublease or lease takeover near ${school} in ${where}?`;
    const mid = n ? ` ${n} listing${n === 1 ? "" : "s"} live${rents.length ? ` from ${money0(Math.min(...rents))}/mo` : ""}.` : "";
    const tail = kind === "housing" ? " Subleases, lease takeovers and local student groups." : " List your place or find one with the Sublease War Room.";
    const desc = (lead + mid + tail).slice(0, 200);
    const tidy = (t) => htmlEsc(t);
    page = page
      .replace(/<title>[^<]*<\/title>/, `<title>${tidy(title)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*(")/, `$1${htmlEsc(desc)}$2`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${tidy(title)}$2`)
      .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${htmlEsc(desc)}$2`)
      .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${tidy(title)}$2`)
      .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${htmlEsc(desc)}$2`);
    const faq = [...page.matchAll(/<details><summary>([^<]+)<\/summary><p>([^<]+)<\/p><\/details>/g)].map((m) => [m[1], m[2]]);
    const dec = (t) => t.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const ld = [
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Student housing", item: base + "/housing.html" }, { "@type": "ListItem", position: 2, name: dec(title), item: base + "/" + file }] },
      ...(faq.length ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: dec(q), acceptedAnswer: { "@type": "Answer", text: dec(a) } })) }] : []),
      ...(n ? [{ "@context": "https://schema.org", "@type": "ItemList", name: `Student listings near ${school}`, itemListElement: ls.map((l, i) => ({ "@type": "ListItem", position: i + 1, name: l.title || "Listing", url: base + "/sublease-listing.html?id=" + l.id })) }] : []),
    ];
    page = page.replace("</head>", ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`).join("") + "</head>");
  } catch {}
  return page;
}

// Student-created markets, merged into the static directory pages so they read like every other market.
const studentMarkets = async (env) => {
  const { results } = await env.DB.prepare(
    "SELECT market, MAX(market_name) name, MAX(json_extract(data_json,'$.school')) school FROM sublease_listings WHERE market LIKE 'c-%' AND status IN ('live','filled','paused','expired') GROUP BY market ORDER BY name LIMIT 300",
  ).all().catch(() => ({ results: [] }));
  return results.filter((r) => /^c-[a-z0-9-]{2,58}$/.test(r.market)).map((r) => {
    const name = String(r.name || ""), st = (name.match(/[,\s]\s*([A-Za-z]{2})\s*$/) || [, ""])[1].toUpperCase();
    return { slug: String(r.market).slice(2), name, school: String(r.school || name), st, city: name.split(",")[0].replace(/\s+[A-Za-z]{2}$/, "").trim() };
  });
};
export async function injectStudentMarkets(env, path, html) {
  try {
    const ms = await studentMarkets(env);
    if (!ms.length) return html;
    const E = htmlEsc;
    if (/^\/housing(\.html)?$/.test(path)) {
      for (const m of ms) {
        const href = "housing-" + m.slug + ".html";
        if (html.includes('href="' + href + '"')) continue;
        const card = `<a class="market-card" href="${href}" data-city="${E(m.name)}" data-state="${E(m.st)}" data-search="${E((m.name + " " + m.school + " " + m.st + " added by students").toLowerCase())}"><h2>${E(m.name)}</h2><span class="school">${E(m.school)}</span><span class="link">See available rentals \u2192</span></a>`;
        const g = html.indexOf('data-state-group="' + m.st + '"');
        if (m.st && g >= 0) {
          const end = html.indexOf("</div></section>", g);
          if (end >= 0) html = html.slice(0, end) + card + html.slice(end);
        } else {
          const last = html.lastIndexOf('data-state-group="');
          const end = last >= 0 ? html.indexOf("</div></section>", last) : -1;
          if (end >= 0) html = html.slice(0, end + 16) + `<section class="state-group" id="state-${E(m.st || "new")}" data-state-group="${E(m.st || "new")}"><h2 class="state-heading">${E(STATE_NAMES[m.st] || m.st || "Added by students")} <span>1</span></h2><div class="market-grid">${card}</div></section>` + html.slice(end + 16);
        }
      }
      return html;
    }
    if (/^\/sublease-by-school(\.html)?$/.test(path)) {
      for (const m of ms) {
        const href = "sublease-" + m.slug + ".html";
        if (html.includes('href="' + href + '"')) continue;
        const li = `<li><a href="${href}">Sublease near ${E(m.school)} <span class="muted">(${E(m.name)})</span></a></li>`;
        const h = m.st ? html.indexOf("<h3>" + m.st + "</h3>") : -1;
        const end = h >= 0 ? html.indexOf("</ul>", h) : -1;
        if (end >= 0) html = html.slice(0, end) + li + html.slice(end);
        else {
          const g = html.indexOf("<p>Guides:");
          if (g >= 0) html = html.slice(0, g) + `<h3>${E(m.st || "More")}</h3><ul class="link-grid">${li}</ul>` + html.slice(g);
        }
      }
      return html;
    }
    const hub = path.match(/^\/student-housing-([a-z-]+?)(\.html)?$/);
    if (hub) {
      const mine = ms.filter((m) => STATE_NAMES[m.st] && STATE_NAMES[m.st].toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === hub[1]);
      let added = 0;
      for (const m of mine) {
        const href = "housing-" + m.slug + ".html";
        if (html.includes('href="' + href + '"')) continue;
        const i = html.indexOf('<ul class="link-grid">');
        const end = i >= 0 ? html.indexOf("</ul>", i) : -1;
        if (end < 0) continue;
        html = html.slice(0, end) + `<li><a href="${href}">${E(m.city)} student housing near ${E(m.school)}</a></li>` + html.slice(end);
        added++;
      }
      if (added) html = html.replace(/(\d+)( campus markets? with apartments)/, (_, n, t) => { const c = Number(n) + added; return c + (c === 1 ? t.replace("markets", "market") : t.replace(/^ campus market\b(?!s)/, " campus markets")); });
      return html;
    }
  } catch {}
  return html;
}

// Pages for student-created markets, for the sitemap. A market stays once it has had a live listing.
export async function customMarketFiles(env) {
  if (!env.DB) return [];
  const { results } = await env.DB.prepare("SELECT DISTINCT market FROM sublease_listings WHERE market LIKE 'c-%' AND status IN ('live','filled','paused','expired') LIMIT 500").all().catch(() => ({ results: [] }));
  return results.flatMap((r) => ["housing-", "sublease-"].map((p) => p + String(r.market).slice(2) + ".html")).filter((f) => /^(housing|sublease)-[a-z0-9-]{2,58}\.html$/.test(f));
}

// ---------- Student email, sign-in links and follow-up jobs ----------
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SITE = (env) => env.SITE_ORIGIN || "https://astroprostudentresourcecenter.com";

// Owner-only unlock links: a signed link in your alert email marks a payment as received (for when PayPal's instant notice fails).
const ownerSecret = async (env) => {
  let row = await env.DB.prepare("SELECT v FROM sublease_secrets WHERE k='owner'").first();
  if (!row) {
    const v = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    await env.DB.prepare("INSERT OR IGNORE INTO sublease_secrets (k,v) VALUES ('owner',?)").bind(v).run();
    row = await env.DB.prepare("SELECT v FROM sublease_secrets WHERE k='owner'").first();
  }
  return row.v;
};
const unlockToken = async (env, code) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(await ownerSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("unlock:" + code));
  return Array.from(new Uint8Array(sig).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
};
const unlockUrl = async (env, code) => SITE(env) + "/api/sublease/owner-unlock?code=" + code + "&t=" + (await unlockToken(env, code));
const hmacTok = async (env, msg) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(await ownerSecret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
};
const LL_MAX = 12;
// The weekly note to a landlord. Sent from support@ but in the student's name, and replies go to the student.
const sendLandlord = async (env, h, f, listing, n) => {
  const d = JSON.parse(listing.data_json);
  const who = d.ownerName || "A tenant";
  const first = String(who).split(/\s+/)[0];
  const prop = f.property || d.area || "my unit";
  const greet = f.landlord_name ? "Hello " + f.landlord_name + "," : "Hello,";
  const ends = d.endDate ? " (my lease is available from " + d.startDate + " to " + d.endDate + ")" : "";
  const stop = SITE(env) + "/api/sublease/landlord-stop?id=" + f.listing_id + "&t=" + (await hmacTok(env, "ll:" + f.listing_id));
  const body =
    n === 0
      ? [greet, "I'm reaching out to confirm that I'm on the relet list for " + prop + ". I'm doing everything I can on my end to find a qualified tenant, and I want to make sure you're also keeping my unit on your list" + ends + ".", "Could you please reply to confirm that I'm on the list, and let me know where my unit stands?"]
      : n % 4 === 3
        ? [greet, "Quick check-in on my relet for " + prop + ". I'm still actively marketing the unit" + ends + ". Are there any prospective tenants or applications on your side, and is there anything you need from me to move things along?"]
        : [greet, "I'm following up on my relet for " + prop + ". Could you let me know the current status, and whether my unit is still on your relet list? I'm happy to send over any tenant I find so you can start the application right away."];
  if (f.note) body.push(String(f.note));
  body.push("Thank you for your time and help.", "Best,", who);
  const foot = "This weekly check-in was set up by " + who + " using the AstroPro Student Resource Center. Replies go directly to " + first + ". To stop these emails: " + stop;
  const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#172447;max-width:560px">' + body.map((l) => "<p>" + htmlEsc(l) + "</p>").join("") + '<p style="font-size:12px;color:#667085;border-top:1px solid #e5e2d8;padding-top:10px">This weekly check-in was set up by ' + htmlEsc(who) + " using the AstroPro Student Resource Center. Replies go directly to " + htmlEsc(first) + '. <a href="' + htmlEsc(stop) + '">Stop these emails</a></p></div>';
  const subject = (n === 0 ? "Confirming my spot on the relet list: " : "Relet update request: ") + String(prop).slice(0, 70);
  return !!(await h.mail?.({ to: f.landlord_email, replyTo: listing.owner_email, fromName: who + " via AstroPro", subject, text: body.join("\n\n") + "\n\n--\n" + foot, html }).catch(() => false));
};
const mailHtml = (heading, lines, label, url, site) => {
  const base = site || "https://astroprostudentresourcecenter.com";
  return (
    '<div style="background:#f4f2ec;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#172447">' +
    '<div style="max-width:560px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e5e2d8">' +
    '<div style="padding:22px 24px 16px;text-align:center"><a href="' + htmlEsc(base) + '"><img src="' + htmlEsc(base) + '/brand/email-logo.png" width="260" alt="AstroPro Student Resource Center" style="border:0;max-width:100%;height:auto"></a></div>' +
    '<div style="height:5px;background:#E77B25"></div>' +
    '<div style="padding:26px 28px 8px">' +
    '<div style="font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#E77B25;font-weight:700;margin-bottom:6px">Sublease War Room</div>' +
    '<h2 style="margin:0 0 14px;font-size:22px;line-height:1.3">' + htmlEsc(heading) + "</h2>" +
    lines.map((l) => '<p style="line-height:1.6;margin:0 0 12px;font-size:15px">' + htmlEsc(l) + "</p>").join("") +
    '<p style="margin:22px 0"><a href="' + htmlEsc(url) + '" style="background:#E77B25;color:#fff;text-decoration:none;padding:14px 26px;border-radius:8px;font-weight:700;display:inline-block;font-size:15px">' + htmlEsc(label) + "</a></p>" +
    '<p style="font-size:12px;color:#667085;line-height:1.5;word-break:break-all">Button not working? Copy this link into your browser:<br>' + htmlEsc(url) + "</p>" +
    '<p style="font-size:14px;margin:18px 0 6px">Questions? Just reply to this email and a real person will help.</p>' +
    '<p style="font-size:14px;margin:0 0 20px">&mdash; The AstroPro Team</p></div>' +
    '<div style="background:#172447;color:#c9d1e6;text-align:center;padding:16px 20px;font-size:12px;line-height:1.6">AstroPro Student Resource Center<br><a href="' + htmlEsc(base) + '" style="color:#fff">astroprostudentresourcecenter.com</a></div>' +
    "</div></div>"
  );
};
const sendStudent = async (h, to, subject, lines, label, url, opts = {}) => {
  if (!h.mail || !EMAIL_RE.test(to || "")) return false;
  return !!(await h.mail({ to, replyTo: opts.replyTo, subject, text: lines.join("\n\n") + "\n\n" + label + ": " + url + "\n\n- The AstroPro Team\nAstroPro Student Resource Center\n", html: mailHtml(subject, lines, label, url, h.site) }).catch(() => false));
};
const bump = (env, name) =>
  env.DB.prepare("INSERT INTO sublease_events (day,name,n) VALUES (?,?,1) ON CONFLICT(day,name) DO UPDATE SET n=n+1")
    .bind(new Date().toISOString().slice(0, 10), name)
    .run()
    .catch(() => null);

// Runs every 15 minutes: nudge students who paid but have not filled the form, tell the owner about stalled checkouts.

// Admin alert for each newly live listing: the post text and steps to share it from the AstroPro Facebook page into local housing groups.
const shareAlert = async (env, h, id) => {
  try {
    const row = await env.DB.prepare("SELECT data_json FROM sublease_listings WHERE id=?").bind(id).first();
    if (!row) return;
    const d = JSON.parse(row.data_json);
    const fmt = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    const bed = d.bedrooms === 0 ? "studio" : d.bedrooms + "-bedroom";
    const verb = { sublease: "SUBLEASE", relet: "RELET", assignment: "LEASE TAKEOVER" }[d.type] || "SUBLEASE";
    const school = d.school || d.marketName;
    const url = SITE(env) + "/sublease-listing.html?id=" + id;
    const post =
      "\u{1F6A8} " + verb + ": " + bed + " near " + school + " for $" + d.rent + "/mo\n\n\u{1F4CD} " + d.area + "\n\u{1F4C5} " + fmt(d.startDate) + " to " + fmt(d.endDate) + "\n\u{1F6CF} " + bed + ", " + d.bathrooms + " bath\n\nTHE DETAILS\n" + d.description + "\n\nTours are open now, in person or on live video. Tap the link to see every photo, then message the student and they'll reply fast.\n\u{1F449} " + url;
    await h.notify?.(
      "SHARE TO FACEBOOK GROUPS: " + d.marketName + " (" + id + ")",
      "A new listing is live. To share it from the AstroPro Facebook page:\n\n1. Open the AstroPro page and go to the " + d.marketName + " / " + school + " housing groups it belongs to.\n2. Post the text below in each one (skip groups that don't allow posts).\n3. Reply to this email or tell Claude how many groups it went to, so we can tell the student.\n\nListing: " + url + "\n\n----- POST TEXT -----\n" + post,
    );
  } catch {}
};
const nowD0 = () => new Date();
// Builds the weekly progress email from the listing's own numbers. No market data, nothing invented.
export const weeklyMail = async (env, r, site) => {
  const d = JSON.parse(r.data_json || "{}");
  const leads = (await env.DB.prepare("SELECT COUNT(*) c FROM sublease_leads WHERE listing_id=?").bind(r.id).first().catch(() => null))?.c || 0;
  const watchers = (await env.DB.prepare("SELECT COUNT(*) c FROM sublease_watch WHERE market=?").bind(r.market).first().catch(() => null))?.c || 0;
  const days = Math.max(1, Math.floor((Date.now() - Date.parse(r.created_at)) / 86400000));
  const views = r.views || 0;
  const tip = views < 10 ? "Few people have seen it. Add a short video tour or a perk like a free week, and repost it in your school's groups today."
    : leads === 0 ? "People are looking but not messaging. A small perk or a slightly lower rent usually gets the first message."
    : "People are writing to you. Reply fast, and ask when they want to move in.";
  const lines = [
    "Here's how your listing is doing after " + days + " days.",
    views + " views and " + leads + " " + (leads === 1 ? "message" : "messages") + " so far." + (watchers ? " " + watchers + " " + (watchers === 1 ? "student has" : "students have") + " asked to hear about places near " + (d.school || r.market_name) + "." : ""),
    tip,
    "Already found someone? Mark your listing filled in the app so students stop messaging you. Reply to this email to stop these updates.",
  ];
  return { subject: "Your sublease this week: " + views + " views, " + leads + " " + (leads === 1 ? "message" : "messages"), lines, label: "Open your listing", url: site + "/sublease-listing.html?id=" + r.id };
};
export async function runSubleaseJobs(env, h) {
  if (!env.DB) return;
  const site = SITE(env);
  // One-off scheduled emails (sent from the support address through the branded template)
  const { results: dueMail } = await env.DB.prepare(
    "SELECT id, to_email, subject, lines, label, url, html FROM scheduled_mail WHERE sent_at IS NULL AND send_at <= ? LIMIT 20",
  ).bind(new Date().toISOString()).all().catch(() => ({ results: [] }));
  for (const m of dueMail) {
    let lines = [];
    try { lines = JSON.parse(m.lines); } catch {}
    const sent = m.html ? !!(h.mail && (await h.mail({ to: m.to_email, subject: m.subject, text: m.subject + "\n\n" + m.url + "\n\n- The AstroPro Student Resource Center team\n", html: m.html }).catch(() => false))) : await sendStudent(h, m.to_email, m.subject, lines, m.label, m.url);
    if (sent) {
      await env.DB.prepare("UPDATE scheduled_mail SET sent_at=? WHERE id=?").bind(new Date().toISOString(), m.id).run().catch(() => null);
    }
  }
  // Daily numbers email (7am Central) to the team inbox. Only when DAILY_DIGEST is "on".
  if (env.DAILY_DIGEST === "on" && nowD0().getUTCHours() === 13) try {
    const today = nowD0().toISOString().slice(0, 10);
    const claim = await env.DB.prepare("INSERT OR IGNORE INTO sublease_events (day,name,n) VALUES (?,?,1)").bind(today, "digest_sent").run();
    if (claim?.meta?.changes === 1) {
      const since = new Date(Date.now() - 86400000).toISOString();
      const n = async (q, ...b) => Number((await env.DB.prepare(q).bind(...b).first().catch(() => null))?.n || 0);
      const users = await n("SELECT COUNT(*) n FROM app_users WHERE created_at > ?", since);
      const usersAll = await n("SELECT COUNT(*) n FROM app_users");
      const listings = await n("SELECT COUNT(*) n FROM sublease_listings WHERE created_at > ?", since);
      const paid = await n("SELECT COUNT(*) n FROM sublease_listings WHERE paid_at > ?", since);
      const credits = await n("SELECT COUNT(*) n FROM sublease_credits WHERE paid_at > ?", since);
      const subs = await n("SELECT COUNT(*) n FROM app_subscriptions WHERE updated_at > ? AND status='active'", since);
      const ev = async (name) => n("SELECT COALESCE(SUM(n),0) n FROM sublease_events WHERE name=? AND day>=?", name, new Date(Date.now() - 86400000).toISOString().slice(0, 10));
      await h.notify?.("Daily numbers: " + users + " new app sign-ups, " + (paid + credits + subs) + " payments", [
        "Last 24 hours:",
        "New app sign-ups: " + users + " (" + usersAll + " total)",
        "New listings: " + listings,
        "PayPal payments (War Room): " + (paid + credits) + " (new paid listings " + paid + ", credits waiting for a listing " + credits + ")",
        "App Store purchases active/updated: " + subs,
        "Page views: " + (await ev("view")) + ", PayPal clicks: " + (await ev("pay_click")) + ", form submits: " + (await ev("form_submit")),
        "",
        "Apple's own download count lags about a day: App Store Connect > Trends.",
      ].join("\n"));
    }
  } catch {}
  // Weekly progress email to listing owners. OFF until WEEKLY_EMAIL is set to "on" (the owner reviews the preview first).
  if (env.WEEKLY_EMAIL === "on" && nowD0().getUTCHours() >= 15 && nowD0().getUTCHours() < 21) try {
    const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
    const { results: wk } = await env.DB.prepare(
      "SELECT l.id, l.owner_email, l.market, l.market_name, l.views, l.created_at, l.data_json FROM sublease_listings l LEFT JOIN sublease_weekly w ON w.listing_id=l.id LEFT JOIN sublease_nudge n ON n.listing_id=l.id WHERE l.status='live' AND l.created_at < ? AND (w.last_sent IS NULL OR w.last_sent < ?) AND COALESCE(n.off,0)=0 AND l.owner_email IS NOT NULL LIMIT 4",
    ).bind(cutoff, cutoff).all();
    for (const r of wk) {
      const mail = await weeklyMail(env, r, site);
      const ok = await sendStudent(h, r.owner_email, mail.subject, mail.lines, mail.label, mail.url);
      if (ok) await env.DB.prepare("INSERT INTO sublease_weekly (listing_id,last_sent) VALUES (?,?) ON CONFLICT(listing_id) DO UPDATE SET last_sent=excluded.last_sent").bind(r.id, new Date().toISOString()).run().catch(() => null);
    }
  } catch {}
  // Auto-Pilot: weekly rent step for listings whose owner opted in, only if nobody has messaged since the last change.
  try {
    const wkAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const { results: aps } = await env.DB.prepare(
      "SELECT a.listing_id, a.step, a.floor, a.last_change, a.drops, l.owner_email, l.data_json FROM sublease_autopilot a JOIN sublease_listings l ON l.id=a.listing_id WHERE l.status='live' AND a.last_change < ? LIMIT 6",
    ).bind(wkAgo).all();
    for (const a of aps) {
      const leads = Number((await env.DB.prepare("SELECT COUNT(*) n FROM sublease_leads WHERE listing_id=? AND created_at > ?").bind(a.listing_id, a.last_change).first())?.n) || 0;
      const nowIso = new Date().toISOString();
      if (leads > 0) { await env.DB.prepare("UPDATE sublease_autopilot SET last_change=? WHERE listing_id=?").bind(nowIso, a.listing_id).run(); continue; }
      let d = {}; try { d = JSON.parse(a.data_json); } catch {}
      const cur = Number(d.rent) || 0, next = Math.max(a.floor, cur - a.step);
      if (!cur || next >= cur) { await env.DB.prepare("UPDATE sublease_autopilot SET last_change=? WHERE listing_id=?").bind(nowIso, a.listing_id).run(); continue; }
      d.rent = next;
      await env.DB.batch([
        env.DB.prepare("UPDATE sublease_listings SET data_json=?, updated_at=? WHERE id=?").bind(JSON.stringify(d), nowIso, a.listing_id),
        env.DB.prepare("UPDATE sublease_autopilot SET last_change=?, drops=drops+1 WHERE listing_id=?").bind(nowIso, a.listing_id),
      ]);
      if (a.owner_email) await sendStudent(h, a.owner_email, "Auto-Pilot lowered your rent to $" + next, [
        "Nobody messaged about your place this week, so Auto-Pilot lowered the rent from $" + cur + " to $" + next + ", like you asked.",
        next <= a.floor ? "That's the lowest price you set, so it won't go any lower. You can change that in the app." : "If it's still quiet next week, it goes down another $" + a.step + ", never below $" + a.floor + ".",
        "You can turn Auto-Pilot off any time in the app under Sublease Strategy.",
      ], "See my listing", site + "/sublease-listing.html?id=" + a.listing_id).catch(() => null);
    }
  } catch {}
  // City watchers: one email when a live listing first exists in the city they asked about
  try {
    const { results: ws } = await env.DB.prepare(
      "SELECT w.email, w.market, w.market_name FROM sublease_watch w WHERE w.notified_at IS NULL AND EXISTS (SELECT 1 FROM sublease_listings l WHERE l.market=w.market AND l.status='live' AND (l.expires_at IS NULL OR l.expires_at > ?)) LIMIT 8",
    ).bind(new Date().toISOString()).all();
    for (const w of ws) {
      const slug = String(w.market).replace(/^(housing-|c-)/, "");
      const ok = await sendStudent(h, w.email, "A place just went up in " + (w.market_name || "your city"), [
        "You asked us to tell you when a sublease or relet went up near " + (w.market_name || "your campus") + ".",
        "One just did. Tap below to see photos, dates and the rent. Places can go fast, so message the student soon.",
        "This is the only email you'll get about it. Always tour (in person or on video) and get the landlord's OK in writing before you send any money.",
      ], "See what's new", site + "/sublease-" + slug + ".html");
      if (ok) await env.DB.prepare("UPDATE sublease_watch SET notified_at=? WHERE email=? AND market=?").bind(new Date().toISOString(), w.email, w.market).run().catch(() => null);
    }
  } catch {}
  // App access: anyone who paid on the website gets the LeaseEscape app included. Send the download link once per paid listing.
  try {
    const { results: arows } = await env.DB.prepare(
      "SELECT l.id, l.owner_email, l.data_json FROM sublease_listings l WHERE l.status='live' AND l.tier!='post' AND l.paid_at IS NOT NULL AND l.paid_at > ? AND l.owner_email IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sublease_events e WHERE e.day='appinvite' AND e.name=l.id) LIMIT 5"
    ).bind(new Date(Date.now() - 14 * 86400000).toISOString()).all().catch(() => ({ results: [] }));
    for (const r of arows) {
      let d0 = {};
      try { d0 = JSON.parse(r.data_json); } catch {}
      if (d0.demo === true) continue;
      const first = String(d0.ownerName || "").trim().split(/\s+/)[0] || "there";
      const ok = await sendStudent(h, r.owner_email, "Your LeaseEscape app access is ready", [
        "Hi " + first + ",",
        "Because you boosted your listing with us, the LeaseEscape app is included for you. Download it, then sign in with this email address (" + r.owner_email + ") and everything unlocks automatically: your listing, replies from students, the Sublease Launch Pad with 22 platforms, ready-to-post ads and your 30-day plan.",
        "You will also get a short reminder each morning with your next steps, so nothing slips.",
      ], "Download LeaseEscape", "https://apps.apple.com/app/id6847864453?ct=email-appaccess");
      if (ok) await env.DB.prepare("INSERT OR IGNORE INTO sublease_events (day,name,n) VALUES ('appinvite',?,1)").bind(r.id).run().catch(() => null);
    }
  } catch {}
  // Daily "today's 3 things" email (about 10am Central), live listings only, once per day, stops after day 30 or when the student opts out
  const nowD = new Date(), todayD = nowD.toISOString().slice(0, 10);
  if (nowD.getUTCHours() >= 15 && nowD.getUTCHours() < 21) try {
    const { results: nrows } = await env.DB.prepare(
      "SELECT l.id, l.owner_email, l.paid_at, l.data_json, p.done FROM sublease_listings l LEFT JOIN sublease_progress p ON p.listing_id=l.id LEFT JOIN sublease_nudge n ON n.listing_id=l.id WHERE l.status='live' AND l.tier!='post' AND l.paid_at IS NOT NULL AND l.paid_at < ? AND (n.last_day IS NULL OR n.last_day < ?) AND COALESCE(n.off,0)=0 LIMIT 10",
    ).bind(new Date(Date.now() - 20 * 3600000).toISOString(), todayD).all().catch(() => ({ results: [] }));
    for (const r of nrows) {
      const day = Math.floor((Date.now() - new Date(r.paid_at).getTime()) / 86400000) + 1;
      let done = [];
      try { done = r.done ? JSON.parse(r.done) : []; } catch {}
      const ds = new Set(done);
      const isDone = (t) => ds.has(t.id) || (t.do && t.do.startsWith("plat:") && ds.has("p_" + t.do.slice(5)));
      let d0 = {};
      try { d0 = JSON.parse(r.data_json); } catch {}
      if (day <= 30 && d0.demo !== true) {
        const pend = [...PLAN.filter((x) => x.d === day), ...PLAN.filter((x) => x.d < day).reverse()].flatMap((x) => x.tasks.filter((t) => !isDone(t))).slice(0, 3);
        if (pend.length) {
          const code = await hmacTok(env, "nudge:" + r.id);
          const lines = ["Day " + day + " of 30 on your sublease. Here is what to do next:", ...pend.map((t, i) => (i + 1) + ". " + t.t), "Tip: " + TIPS[(day - 1) % TIPS.length], ...(day <= 7 ? ["Get the app, included with your package: https://apps.apple.com/app/id6847864453?ct=email-daily"] : []), "Stop these daily reminders: " + site + "/api/sublease/nudge-off?id=" + r.id + "&t=" + code];
          const ok = await sendStudent(h, r.owner_email, "Day " + day + ": your next " + pend.length + " step" + (pend.length === 1 ? "" : "s") + " to sublease your place", lines, "Open my Command Center", site + "/sublease-manage.html");
          if (!ok) continue;
        }
      }
      await env.DB.prepare("INSERT INTO sublease_nudge (listing_id,last_day) VALUES (?,?) ON CONFLICT(listing_id) DO UPDATE SET last_day=excluded.last_day").bind(r.id, todayD).run().catch(() => null);
    }
  } catch {}
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  // Paid, but no listing yet
  const { results: paid } = await env.DB.prepare(
    "SELECT i.code, i.email, i.reminders, c.paid_at FROM sublease_intents i JOIN sublease_credits c ON c.code=i.code WHERE c.listing_id IS NULL AND i.reminders < 3 AND NOT EXISTS (SELECT 1 FROM sublease_listings l WHERE l.pay_code=i.code OR l.id=i.code)",
  ).all().catch(() => ({ results: [] }));
  const owed = [];
  for (const r of paid) {
    const waitMin = [20, 24 * 60, 3 * 24 * 60][r.reminders];
    if (!(r.paid_at < ago(waitMin))) continue;
    const url = site + "/sublease-war-room.html?code=" + r.code + "#start";
    const sent = await sendStudent(h, r.email, "Finish your Sublease War Room listing", ["Thanks for your payment. Your spot is saved and your form is ready.", "It takes about 5 minutes: add your place, photos and dates, and we'll build your ready-to-post ads and your private dashboard."], "Finish my listing", url);
    await env.DB.prepare("UPDATE sublease_intents SET reminders=reminders+1 WHERE code=?").bind(r.code).run().catch(() => null);
    if (r.reminders === 0) owed.push(r.email + (sent ? " (we emailed them)" : " (NOT emailed: send them " + url + ")"));
  }
  if (owed.length)
    await h.notify?.("Paid but has not filled out the form (" + owed.length + ")", "These students paid $39 and have not submitted their listing yet:\n\n" + owed.join("\n") + "\n\nA reminder goes out automatically. You can also reach out yourself.");
  // Weekly landlord check-ins (live or paused listings only)
  const { results: ll } = await env.DB.prepare(
    "SELECT f.*, l.data_json, l.owner_email FROM sublease_landlord f JOIN sublease_listings l ON l.id=f.listing_id WHERE f.active=1 AND f.sent < ? AND f.next_at <= ? AND l.status IN ('live','paused') LIMIT 25",
  ).bind(LL_MAX, new Date().toISOString()).all().catch(() => ({ results: [] }));
  for (const f of ll) {
    const ok = await sendLandlord(env, h, f, f, f.sent);
    const nextAt = new Date(Date.now() + (ok ? 7 * 86400000 : 3600000)).toISOString();
    if (ok) await env.DB.prepare("UPDATE sublease_landlord SET sent=sent+1, last_sent=?, next_at=? WHERE listing_id=?").bind(new Date().toISOString(), nextAt, f.listing_id).run().catch(() => null);
    else await env.DB.prepare("UPDATE sublease_landlord SET next_at=? WHERE listing_id=?").bind(nextAt, f.listing_id).run().catch(() => null);
    if (ok) await bump(env, "landlord_sent");
  }
  // Live listings: no-message nudge (day 5), renewal heads-up (7 days before the end), weekly progress email.
  const nowIso = new Date().toISOString();
  const soon = new Date(Date.now() + 7 * 86400000).toISOString();
  const manage = site + "/sublease-manage.html";
  const liveBase = "SELECT id, owner_email, views, shares, renewed, expires_at, json_extract(data_json,'$.title') title, (SELECT COUNT(*) FROM sublease_leads WHERE listing_id=sublease_listings.id) msgs FROM sublease_listings WHERE status='live' AND expires_at > ? ";
  const { results: noMsg } = await env.DB.prepare(liveBase + "AND nudge_sent=0 AND paid_at < ? AND (SELECT COUNT(*) FROM sublease_leads WHERE listing_id=sublease_listings.id)=0 LIMIT 20")
    .bind(nowIso, ago(5 * 1440)).all().catch(() => ({ results: [] }));
  for (const r of noMsg) {
    await env.DB.prepare("UPDATE sublease_listings SET nudge_sent=1 WHERE id=?").bind(r.id).run().catch(() => null);
    await sendStudent(h, r.owner_email, "No messages yet? Try these 3 quick fixes", [
      "Your listing has had " + (r.views || 0) + " view" + (r.views === 1 ? "" : "s") + " and no messages yet. That's normal in the first week, and it's usually fixable.",
      "1) Post it in one more place (your Facebook group and school housing board work best). 2) Refresh the post with \"still available\" and a new photo. 3) If it has been a week, try lowering the rent by $25-50, since subleases fill fast when they're priced a little under the market.",
      "Your War Room has a button that copies your ready-made post and opens each site for you.",
    ], "Open my Sublease War Room", manage);
    await bump(env, "nudge_sent");
  }
  const { results: ending } = await env.DB.prepare(liveBase + "AND renew_sent=0 AND expires_at < ? LIMIT 20").bind(nowIso, soon).all().catch(() => ({ results: [] }));
  for (const r of ending) {
    await env.DB.prepare("UPDATE sublease_listings SET renew_sent=1 WHERE id=?").bind(r.id).run().catch(() => null);
    const endDate = new Date(r.expires_at).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/Chicago" });
    await sendStudent(h, r.owner_email, "Your listing ends on " + endDate, [
      "Your Sublease War Room listing \"" + String(r.title || "your place").slice(0, 70) + "\" comes down on " + endDate + ".",
      r.renewed ? "If you found someone, open your War Room and tap Mark as filled. If you still need someone, you can list again from the War Room page." : "Still need someone? Open your War Room and tap \"Keep my listing live 30 more days\". It's free and takes one tap. If you found someone, tap Mark as filled instead.",
    ], "Open my Sublease War Room", manage);
    await bump(env, "renew_sent");
  }
  const { results: digest } = await env.DB.prepare(liveBase + "AND ((digest_at IS NULL AND paid_at < ?) OR digest_at < ?) LIMIT 20").bind(nowIso, ago(7 * 1440), ago(7 * 1440)).all().catch(() => ({ results: [] }));
  for (const r of digest) {
    await env.DB.prepare("UPDATE sublease_listings SET digest_at=? WHERE id=?").bind(nowIso, r.id).run().catch(() => null);
    await sendStudent(h, r.owner_email, "How your listing is doing this week", [
      "\"" + String(r.title || "Your place").slice(0, 70) + "\" so far: " + (r.views || 0) + " view" + (r.views === 1 ? "" : "s") + ", " + (r.shares || 0) + " share" + (r.shares === 1 ? "" : "s") + ", " + r.msgs + " message" + (r.msgs === 1 ? "" : "s") + ".",
      r.msgs ? "Reply fast. Students usually go with the first person who answers." : "Share your link in your Facebook group again and refresh the post. A new photo or a small price drop gets listings moving.",
    ], "Open my Sublease War Room", manage);
    await bump(env, "digest_sent");
  }
  // Checkout started, nothing recorded
  const { results: stalled } = await env.DB.prepare(
    "SELECT i.code, i.email, i.abandon_sent FROM sublease_intents i WHERE i.owner_alerted=0 AND i.created_at < ? AND NOT EXISTS (SELECT 1 FROM sublease_credits c WHERE c.code=i.code) AND NOT EXISTS (SELECT 1 FROM sublease_listings l WHERE l.pay_code=i.code OR l.id=i.code)",
  ).bind(ago(30)).all().catch(() => ({ results: [] }));
  if (stalled.length) {
    for (const r of stalled) {
      await env.DB.prepare("UPDATE sublease_intents SET owner_alerted=1 WHERE code=?").bind(r.code).run().catch(() => null);
      await sendStudent(h, r.email, "You started your payment. Pick up where you left off", ["We saw you started checkout for the Sublease War Room but never finished.", "It's $39, one time. That's a lot less than another month of rent on a place you're not living in.", "Once you pay and fill out your listing, it goes live and we share it from our main page to the Facebook groups in your market."], "Finish my Sublease War Room", site + "/sublease-war-room.html?code=" + r.code + "#start");
    }
    await h.notify?.("Checkout started, no payment recorded (" + stalled.length + ")", "These people entered their email and clicked Pay, but no payment has been recorded after 30 minutes:\n\n" + (await Promise.all(stalled.map(async (r) => r.email + "  (code " + r.code + ")\nIf they paid, tap to unlock and email them: " + (await unlockUrl(env, r.code))))).join("\n\n") + "\n\nIf any of them paid in PayPal (item number = the code), the payment notification may have failed. Tap the link under their name to unlock the form and email them.");
  }
}
