// Sublease War Room dashboard: command center on top, a menu on the right, one center at a time in the middle.
import { cityInfo, platformList, PLAN, TIPS, MOTIVATION, llTemplates, HELP, TSH, GUIDES, coachChecks, PRIORITY } from "./war-room-data.js";

const PLAN_DAYS = 30;
const ICONS = {
  today: '<path d="M4 12l5 5L20 6"/>',
  messages: '<path d="M4 5h16v11H8l-4 4z"/>',
  platforms: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  marketing: '<path d="M4 14V9l12-4v14L4 14zM16 8c3 0 4 2 4 4s-1 4-4 4M7 14l1 5h3l-1-5"/>',
  landlord: '<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"/>',
  leads: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M11 8v6M8 11h6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 0c0 2-2.5 2-2.5 4M12 17h.01"/>',
  listing: '<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4"/>',
  coach: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.300 9.300l6.100-.7z"/>',
  learn: '<path d="M3 6c3-1.500 6-1.500 9 0v13c-3-1.500-6-1.500-9 0zM12 6c3-1.500 6-1.500 9 0v13c-3-1.500-6-1.500-9 0z"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ""}</svg>`;
const NAV = [["today", "Today"], ["messages", "Messages"], ["coach", "Listing Coach"], ["platforms", "Platforms"], ["marketing", "Marketing"], ["landlord", "Landlord"], ["leads", "Lead Finder"], ["help", "Help Center"], ["learn", "Learn"], ["listing", "My Listing"]];

export async function mountWarRoom(h) {
  const { id, saved, dash, root, groups, api, $, $$, esc, money, dateText, say, copyText, pingShare, wireShare, shareBar, shrink, typeLabel, kit } = h;
  const headers = { "x-manage-token": saved };
  const store = (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
  const fetchStore = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  let data, l, k, c, plats, texts;
  let doneSet = null;
  let view = fetchStore("astropro.wr.view." + id) || "today";
  let sub = null;
  const edits = {};
  let showPlan = false;
  let helpTab = "tips";
  let mktTab = "flyers";
  const flyers = {};
  let scrollFn = null;

  const persist = () => {
    store("astropro.sublease.done." + id, JSON.stringify([...doneSet]));
    api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "progress", done: [...doneSet] }) }).catch(() => {});
  };
  const isDone = (t) => doneSet.has(t.id) || (t.do && t.do.startsWith("plat:") && doneSet.has("p_" + t.do.slice(5)));
  const postedCount = () => plats.filter((p) => doneSet.has("p_" + p.id)).length;
  const leadCount = () => [...doneSet].filter((x) => /^lf\d+$/.test(x)).length;

  // ---------- data ----------
  const load = async () => {
    try {
      data = await api("/manage/" + id, { headers });
    } catch (e) {
      dash.innerHTML = `<div class="empty-state"><h2>We couldn't open that dashboard.</h2><p>${esc(e.message)}</p><p><a class="btn btn-primary" href="sublease-manage.html?signedout=1">Sign in again</a></p></div>`;
      return false;
    }
    l = data.listing;
    l.ownerName = data.ownerName || "";
    c = cityInfo(l);
    k = kit(l, groups[l.market]);
    k.dates = dateText(l.startDate) + " to " + dateText(l.endDate);
    plats = platformList(l, k.groupUrl);
    if (!doneSet) {
      let local = [];
      try { local = JSON.parse(fetchStore("astropro.sublease.done." + id) || "[]"); } catch {}
      doneSet = new Set(data.progress || local);
    }
    texts = { ...k };
    llTemplates(l, k).forEach((t) => { texts["ll_" + t.id] = t.body; });
    store("astropro.sublease.last", id);
    return true;
  };

  const dayNum = () => (data.paidAt ? Math.min(PLAN_DAYS, Math.max(1, Math.floor((Date.now() - new Date(data.paidAt).getTime()) / 86400000) + 1)) : 1);
  const rawDay = () => (data.paidAt ? Math.max(1, Math.floor((Date.now() - new Date(data.paidAt).getTime()) / 86400000) + 1) : 1);

  // ---------- command center ----------
  const commandCenter = () => {
    const dn = dayNum();
    const all = PLAN.flatMap((d) => d.tasks);
    const planDone = all.filter(isDone).length;
    const pct = Math.round((planDone / all.length) * 100);
    const msLeft = data.expiresAt ? new Date(data.expiresAt).getTime() - Date.now() : 0;
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
    const live = l.status === "live";
    const boost = data.boost || null;
    const tip = TIPS[(rawDay() - 1) % TIPS.length];
    const motto = MOTIVATION[(rawDay() - 1) % MOTIVATION.length];
    const statusText = { pending_payment: "Waiting for payment", live: "Live", paused: "Paused", filled: "Filled", expired: "Expired" }[l.status];
    const tile = (n, label, sub2, w) => `<div class="wr-tile"><strong>${n}</strong><span>${label}</span><small>${sub2 || "&nbsp;"}</small>${w != null ? `<i class="wr-meter"><b data-w="${w}"></b></i>` : ""}</div>`;
    const lastShare = boost && boost.lastAt ? "last " + new Date(boost.lastAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "we share it for you";
    const mini = `<div class="wr-mini" hidden><b>Day ${dn}/${PLAN_DAYS}</b><span>${daysLeft} days left</span><span>${postedCount()}/${plats.length} platforms</span><span>${boost && boost.groups ? boost.groups : 0} FB groups</span><span>${data.leads.length} messages</span><button type="button" data-top>Command center ↑</button></div>`;
    return `${mini}<section class="wr-cc" aria-label="Command center">
      <header class="wr-cc-bar"><span class="wr-live"><i></i>${live ? "LIVE" : esc(statusText.toUpperCase())}</span><b>Sublease War Room · Command Center</b><span class="wr-cc-listing">${esc(l.title)} · ${esc(l.marketName)} · ${money(l.rent)}/mo</span><em>Day ${dn} of ${PLAN_DAYS}</em></header>
      <div class="wr-cc-body">
        <div class="wr-ring" data-ring="${pct}"><span>${pct}%</span><small>of the 30-day plan</small></div>
        <div class="wr-tiles">
          ${tile(daysLeft, "Days left", live ? "of 60 on your listing" : statusText, live ? Math.min(100, Math.round((daysLeft / 60) * 100)) : 0)}
          ${tile(postedCount() + " / " + plats.length, "Platforms posted", "tick them in Platforms", plats.length ? Math.round((postedCount() / plats.length) * 100) : 0)}
          ${tile(boost && boost.groups ? boost.groups : 0, "Facebook groups", esc(lastShare), boost && boost.groups ? 100 : 0)}
          ${tile(data.views || 0, "Views", "on your public page")}
          ${tile(data.shares || 0, "Shares", "link shares")}
          ${tile(data.leads.length, "Messages", data.leads.length ? "from students" : "none yet")}
          ${tile(leadCount(), "Students contacted", "from Lead Finder")}
          ${tile(planDone + " / " + all.length, "Plan tasks", "done so far", pct)}
        </div>
      </div>
      <div class="wr-cc-tip"><span class="wr-cc-tag">Tip of the day</span><p>${esc(tip)}</p><small>${esc(motto)}</small></div>
    </section>`;
  };

  // ---------- today ----------
  const taskRow = (t, day) => {
    const d = isDone(t);
    const target = t.do ? goLabel(t.do) : "";
    return `<li class="wr-task${d ? " done" : ""}"><label class="wr-check"><input type="checkbox" data-task="${t.id}"${d ? " checked" : ""}><span>${esc(t.t)}</span></label>${t.do && !d ? `<button class="btn btn-primary wr-go" type="button" data-go="${esc(t.do)}">${esc(target)} →</button>` : ""}</li>`;
  };
  const goLabel = (to) => {
    if (to.startsWith("plat:")) { const p = plats.find((x) => x.id === to.slice(5)); return p ? "Open " + p.name : "Open"; }
    return { ll: "Open Landlord center", "mkt:flyer": "Open my flyers", "mkt:posts": "Open my posts", leads: "Open Lead Finder", msgs: "Open Messages", "help:tour": "Open the checklist", "help:scams": "Open scam tips", "listing:edit": "Edit my listing", "listing:share": "Open My Listing" }[to] || "Open";
  };
  const todayView = () => {
    const dn = dayNum();
    const pastDue = PLAN.filter((d) => d.d <= dn).flatMap((d) => d.tasks.filter((t) => !isDone(t)).map((t) => ({ ...t, day: d.d })));
    const todays = (PLAN[dn - 1] || PLAN[0]).tasks;
    const todayIds = new Set(todays.map((t) => t.id));
    const earlier = pastDue.filter((t) => !todayIds.has(t.id)).slice(0, 4);
    const next = PLAN.slice(dn, dn + 3);
    const day = PLAN[dn - 1] || PLAN[0];
    const caught = todays.every(isDone) && !earlier.length;
    const total = PLAN.flatMap((d) => d.tasks).length;
    const done = PLAN.flatMap((d) => d.tasks).filter(isDone).length;
    const rec = PRIORITY.map((pid) => plats.find((x) => x.id === pid)).filter((x) => x && !doneSet.has("p_" + x.id)).slice(0, 4);
    const recHtml = rec.length ? `<div class="wr-panel wr-rec"><div class="wr-ph"><span class="wr-eyebrow">Biggest win right now</span><h3>Get your listing on more platforms</h3><p>Students find places on many sites. You're on ${postedCount()} of ${plats.length}. We recommend starting with these:</p></div><div class="wr-rec-grid">${rec.map((x) => `<div class="wr-rec-card"><strong>${esc(x.name)}</strong><span>${esc(x.tag)}</span><button class="btn btn-primary" type="button" data-go="plat:${x.id}">Post here →</button></div>`).join("")}</div><p><button class="btn btn-ghost" type="button" data-nav="platforms">See all ${plats.length} platforms</button></p></div>` : "";
    const appHtml = fetchStore("astropro.wr.app") === "1" ? "" : `<div class="wr-panel wr-app"><div><strong>Use this like an app</strong><p>Add your War Room to your phone's home screen so it opens in one tap. <b>iPhone:</b> open this page in Safari, tap Share, then Add to Home Screen. <b>Android:</b> in Chrome tap the ⋮ menu, then Add to Home screen or Install app. Open it from your email link first so it stays signed in.</p></div><button class="btn btn-ghost" type="button" data-appx>Got it</button></div>`;
    return `${recHtml}${appHtml}<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Day ${dn} · ${esc(day.title)}</span><h2>${caught ? "You're caught up for today" : "Today's mission"}</h2><p>Each item takes you straight to the right place. Tick it off when you're done. Your progress saves to your account.</p></div>
      <ul class="wr-tasks">${todays.map((t) => taskRow(t)).join("")}</ul>
      ${earlier.length ? `<h3 class="wr-sub">Catch up from earlier</h3><ul class="wr-tasks">${earlier.map((t) => taskRow(t)).join("")}</ul>` : ""}
      ${caught ? `<p class="wr-note">Nothing left on today's list. Answer your messages within a few hours and offer two tour times.</p>` : ""}
    </div>
    <div class="wr-panel"><h3>Coming up</h3><div class="wr-up">${next.length ? next.map((d) => `<div><strong>Day ${d.d}</strong><span>${esc(d.title)}</span><small>${d.tasks.map((t) => esc(t.t)).slice(0, 2).join(" · ")}</small></div>`).join("") : "<p>You're at the end of the plan. Keep posting and replying. Open the 30-day view for a second pass.</p>"}</div>
      <p><button class="btn btn-ghost" type="button" data-toggle-plan>${showPlan ? "Hide" : "Show"} the full 30-day plan (${done} of ${total} done)</button></p>
      ${showPlan ? `<div class="wr-plan">${PLAN.map((d) => `<details${d.d === dn ? " open" : ""}><summary><strong>Day ${d.d}: ${esc(d.title)}</strong><span>${d.tasks.filter(isDone).length}/${d.tasks.length}</span></summary><ul class="wr-tasks">${d.tasks.map((t) => taskRow(t)).join("")}</ul></details>`).join("")}</div>` : ""}
    </div>`;
  };

  // ---------- messages ----------
  const messagesView = () => `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Inbox</span><h2>Messages from students (${data.leads.length})</h2></div>${data.leads.length ? data.leads.map((x) => `<article class="sl-lead${x.flagged ? " flagged" : ""}"><header><strong>${esc(x.name)}</strong><time>${new Date(x.created_at).toLocaleString()}</time></header>${x.flagged ? '<p class="sl-warn">Careful: this message uses wording common in rental scams. Don\'t send money or keys, and meet in person first.</p>' : ""}<p>${esc(x.message).replace(/\n/g, "<br>")}</p><p><a href="mailto:${esc(x.email)}?subject=${encodeURIComponent("Re: " + l.title)}">${esc(x.email)}</a>${x.phone ? " · " + esc(x.phone) : ""}</p><p><button class="btn btn-ghost" type="button" data-copy="reply">Copy a reply</button> <button class="btn btn-ghost" type="button" data-copy="followup">Copy a follow-up</button></p></article>`).join("") : `<p>No messages yet. Open Platforms to post in a new place, or Lead Finder to message students who are looking right now.</p>`}</div>`;

  // ---------- platforms ----------
  const KINDS = [["all", "All"], ["rental", "Rental sites"], ["social", "Social and groups"], ["campus", "Campus"], ["roommates", "Roommates and short-term"]];
  let platKind = "all";
  const platformsView = () => {
    const list = plats.filter((p) => platKind === "all" || p.kind === platKind);
    const p = sub && plats.find((x) => x.id === sub);
    const posted = postedCount();
    const card = (x) => `<button class="wr-plat-chip${doneSet.has("p_" + x.id) ? " done" : ""}${p && p.id === x.id ? " on" : ""}" type="button" data-plat="${x.id}"><strong>${esc(x.name)}</strong><span>${esc(x.tag)}</span><em>${doneSet.has("p_" + x.id) ? "Posted ✓" : "Not posted"}</em></button>`;
    const boost = data.boost && data.boost.groups ? data.boost.groups : 0;
    return `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">${posted} of ${plats.length} places posted</span><h2>Platforms</h2><p>Every site has its own page with why we recommend it and a link to ${esc(c.city)}. Pick one, post, and tick it off. We already shared your listing ${boost ? "to " + boost + " Facebook group" + (boost === 1 ? "" : "s") + " in your city" : "to the Facebook groups in your city"} from the AstroPro page, so this list is everything else.</p></div>
      <div class="wr-chips">${KINDS.map(([v, t]) => `<button type="button" class="wr-chip${platKind === v ? " on" : ""}" data-kind="${v}">${t}</button>`).join("")}</div>
      <div class="wr-plat-grid">${list.map(card).join("")}</div></div>
      ${p ? platformDetail(p) : `<div class="wr-panel wr-hint"><p>Select a platform above to see why we recommend it and how to post.</p></div>`}`;
  };
  const platformDetail = (p) => {
    const done = doneSet.has("p_" + p.id);
    return `<div class="wr-panel wr-plat" id="wrPlat"><header><div><span class="wr-eyebrow">${esc(p.tag)}</span><h3>${esc(p.name)}</h3></div><label class="wr-check wr-posted"><input type="checkbox" data-posted="${p.id}"${done ? " checked" : ""}><span>I posted here</span></label></header>
      <p><strong>Why we recommend it:</strong> ${esc(p.why)}</p><ol>${p.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
      <p class="wr-actions"><button class="btn btn-primary" type="button" data-open="${p.id}">Copy my post and open ${esc(p.name)} for ${esc(c.city)} ↗</button>${p.look ? `<a class="btn btn-ghost" href="${esc(p.look)}" target="_blank" rel="noopener">${esc(p.lookLabel)} ↗</a>` : ""}<button class="btn btn-ghost" type="button" data-copy="${p.copy}">Copy the text only</button></p>
      <p class="sl-msg ok" data-open-msg hidden></p>
      ${l.photos ? `<div class="sl-photos"><p><strong>Your photos</strong> (save them to upload):</p>${Array.from({ length: l.photos }, (_, i) => `<a href="/api/sublease/photo/${esc(l.id)}/${i}" download="listing-photo-${i + 1}.jpg"><img alt="Photo ${i + 1}" src="/api/sublease/photo/${esc(l.id)}/${i}" width="96" height="72"><span>Save</span></a>`).join("")}</div>` : ""}
      <p class="fineprint">Sites change their rules and fees, so check each one before you post. Only post if your landlord has approved.</p></div>`;
  };

  // ---------- marketing ----------
  const copyCard = (key, label, text) => `<div class="sl-kit"><div class="sl-kit-head"><h3>${esc(label)}</h3><button class="btn btn-ghost" type="button" data-copy="${key}">Copy</button></div><textarea class="sl-kit-edit" data-kit="${key}" rows="${Math.min(16, String(text).split("\n").length + 1)}" aria-label="${esc(label)} (you can edit it before copying)">${esc(edits[key] ?? text)}</textarea></div>`;
  const marketingView = () => {
    const tabs = [["flyers", "Flyers and images"], ["posts", "Post templates"], ["share", "Share links"], ["print", "Print and hang"]];
    let body = "";
    if (mktTab === "flyers") { const f0 = loadFl(); body = `<p>Built from your listing and your own photos. Add your contact info and any special, then download. Nothing here is shared until you post it.</p><form class="wr-flform" id="wrFlForm" novalidate><div class="field"><label for="fl_phone">Your cell phone (shown on the flyer)</label><input id="fl_phone" name="phone" type="tel" autocomplete="tel" maxlength="24" placeholder="(555) 123-4567" value="${esc(f0.phone || "")}"></div><div class="field"><label for="fl_email">Your email (shown on the flyer)</label><input id="fl_email" name="email" type="email" maxlength="80" value="${esc(f0.email ?? data.ownerEmail ?? "")}"></div><div class="field"><label for="fl_special">Special or move-in perk (optional)</label><input id="fl_special" name="special" type="text" maxlength="64" placeholder="First week free, or Pay no deposit" value="${esc(f0.special || "")}"></div><p><button class="btn btn-primary" type="submit">Update my flyers</button> <span class="sl-msg ok" id="wrFlMsg" hidden></span></p></form>`; body += `<div class="wr-flyers"><figure><div class="wr-canvas" data-flyer="flyer"><p>Building your flyer…</p></div><figcaption><strong>Flyer, 8.5 x 11</strong><span>Print it or send it as an image.</span><button class="btn btn-primary" type="button" data-dl="flyer">Download PNG</button> <button class="btn btn-ghost" type="button" data-print="flyer">Print it</button></figcaption></figure><figure><div class="wr-canvas story" data-flyer="story"><p>Building your story image…</p></div><figcaption><strong>Story, 1080 x 1920</strong><span>For Instagram, Facebook and TikTok stories.</span><button class="btn btn-primary" type="button" data-dl="story">Download PNG</button></figcaption></figure><figure><div class="wr-canvas square" data-flyer="square"><p>Building your post image…</p></div><figcaption><strong>Square post, 1080 x 1080</strong><span>For feed posts, GroupMe and texts.</span><button class="btn btn-primary" type="button" data-dl="square">Download PNG</button></figcaption></figure></div>`; }
    if (mktTab === "posts") body = `<p>Posts written from your listing. Tap a box to edit it, then copy.</p>${copyCard("fb", "Facebook post", k.fb)}${copyCard("long", "Marketplace, Craigslist and listing sites", k.long)}${copyCard("reddit", "Reddit post", k.reddit)}${copyCard("short", "Short post for Instagram, GroupMe and texts", k.short)}${copyCard("bump", "'Still available' bump comment", k.bump)}${copyCard("reply", "Reply to new messages", k.reply)}${copyCard("followup", "Follow-up after a tour or no reply", k.followup)}`;
    if (mktTab === "share") body = `<p>The more places your link lands, the more views you get. It shows your photo, price and title when shared.</p>${shareBar(k.url, l.title + " | " + money(l.rent) + "/mo")}<div class="sl-share"><input readonly aria-label="Your public listing link" value="${esc(k.url)}"><button class="btn btn-ghost" type="button" data-copy="url">Copy link</button></div><p class="fineprint">${data.views || 0} view${data.views === 1 ? "" : "s"} of your public page so far.</p>`;
    if (mktTab === "print") body = `<ol class="wr-steps"><li><strong>Print 10 to 20 flyers.</strong> A campus print shop or library does it for a few dollars. Color is worth it.</li><li><strong>Hang them where students look.</strong> Campus bulletin boards, laundromats, coffee shops, gyms, apartment-complex boards and near the housing office. Ask first where a sign-off is needed.</li><li><strong>Make tear-offs.</strong> Cut vertical strips at the bottom with your listing link so people can grab one.</li><li><strong>Replace them every week.</strong> Fresh paper gets noticed.</li><li><strong>Take a photo of each board</strong> and post it on your story with the link.</li></ol><p><button class="btn btn-primary" type="button" data-nav="marketing" data-mkt="flyers">Get my flyer</button></p>`;
    return `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Marketing center</span><h2>Flyers, images and posts</h2></div><div class="wr-chips">${tabs.map(([v, t]) => `<button type="button" class="wr-chip${mktTab === v ? " on" : ""}" data-mkt="${v}">${t}</button>`).join("")}</div>${body}</div>`;
  };

  // ---------- landlord ----------
  const landlordView = () => {
    const manual = doneSet.has("ll_manual");
    const ll = data.landlord;
    const on = !!(ll && ll.active);
    const have = !!ll;
    const live = ["live", "paused"].includes(l.status);
    const tpls = llTemplates(l, k);
    const confirmed = doneSet.has("ll_confirmed");
    return `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Landlord center</span><h2>Landlord accountability</h2><p>Landlords fill units fast and forget about relet lists. Keep yours accountable. Many states expect a landlord to make reasonable efforts to re-rent a unit when a tenant leaves early. Check your lease and your state's rules, and keep every email as a record.</p></div>
      <div class="wr-mode" role="group" aria-label="Who sends the emails"><button type="button" class="wr-mode-btn${manual ? "" : " on"}" data-mode="auto"><strong>Automatic</strong><span>We email your landlord for you, every week</span></button><button type="button" class="wr-mode-btn${manual ? " on" : ""}" data-mode="manual"><strong>Manual</strong><span>You send the emails yourself</span></button></div>
      <label class="wr-check wr-confirm"><input type="checkbox" data-task="ll_confirmed"${confirmed ? " checked" : ""}><span>My landlord confirmed I'm on the relet list</span></label>
      ${manual ? `<p class="wr-note">Manual mode: your weekly check-ins are paused. Copy any template below, or open it in your email app.</p>` : ""}
      ${!manual && on ? `<div class="callout sl-ll-on"><p><strong>Weekly check-ins are on</strong> for <strong>${esc(ll.email)}</strong>. ${ll.sent} sent${ll.lastSent ? ", last on " + new Date(ll.lastSent).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}. Replies go to ${esc(data.ownerEmail || "you")}.</p><p><button class="btn btn-ghost" type="button" data-ll-stop>Stop the check-ins</button> <button class="btn btn-ghost" type="button" data-ll-change>Change landlord</button></p></div>` : ""}
      ${!manual && live ? `<form id="slLLForm" class="sl-form callout" novalidate${on ? " hidden" : ""}><div class="field"><label for="ll_email">Your landlord or leasing office email</label><input id="ll_email" name="landlordEmail" type="email" autocomplete="off" placeholder="leasing@yourbuilding.com" value="${esc(have ? ll.email : "")}" required></div><div class="field"><label for="ll_name">Their name (optional)</label><input id="ll_name" name="landlordName" type="text" maxlength="80" placeholder="Ms. Garcia"></div><div class="field"><label for="ll_prop">Your building or unit (optional)</label><input id="ll_prop" name="property" type="text" maxlength="120" value="${esc(l.area)}"></div><div class="field"><label for="ll_note">Add a personal line (optional)</label><input id="ll_note" name="note" type="text" maxlength="300" placeholder="I'm moving out May 15 and can show the unit anytime."></div><p><button class="btn btn-primary" type="submit">Email my landlord now and every week</button></p><p class="sl-msg" id="slLLMsg" hidden></p><p class="fineprint">Your landlord gets a stop link in every email.</p></form>` : ""}
      ${!live && !manual ? '<p class="fineprint">Automatic check-ins start once your listing is live.</p>' : ""}
    </div>
    <div class="wr-panel"><h3>Templates</h3><p>${manual ? "Copy a template or open it in your email app." : have ? "Pick a template and we send it to your landlord now, in your name. Replies come to you." : "Add your landlord's email above, then pick a template to send it now. Or copy any of them."}</p>
      <div class="wr-tpls">${tpls.map((t) => `<article class="wr-tpl"><header><div><h4>${esc(t.name)}</h4><small>${esc(t.when)}</small></div></header><textarea class="sl-kit-edit" data-kit="ll_${t.id}" rows="${Math.min(14, t.body.split("\n").length + 1)}" aria-label="${esc(t.name)} (you can edit it before sending)">${esc(edits["ll_" + t.id] ?? t.body)}</textarea><p class="wr-actions"><button class="btn btn-ghost" type="button" data-copy="ll_${t.id}">Copy</button><a class="btn btn-ghost" data-mailto="${t.id}" href="#">Open in my email app</a>${!manual && have && live ? `<button class="btn btn-primary" type="button" data-llsend="${t.id}">Send to my landlord now</button>` : ""}</p><p class="sl-msg" data-llmsg="${t.id}" hidden></p></article>`).join("")}</div></div>`;
  };

  // ---------- lead finder ----------
  const leadsView = () => {
    const g = k.groupUrl;
    const q1 = ["looking for housing", "need a sublease", "looking for apartment", "looking for a roommate", "need a place for spring"];
    const sch = l.school || c.city;
    const gs = (q) => (g ? g.replace(/\/?$/, "/") + "search/?q=" + encodeURIComponent(q) : "https://www.facebook.com/search/posts/?q=" + encodeURIComponent(q + " " + c.city));
    const rows = [
      ["Your city's Facebook group", q1.map((q) => [q, gs(q)])],
      ["Facebook posts about " + c.city, q1.slice(0, 3).map((q) => [q, "https://www.facebook.com/search/posts/?q=" + encodeURIComponent(q + " " + c.city)])],
      ["Reddit", ["looking for housing", "sublease wanted", "need a roommate"].map((q) => [q, "https://www.reddit.com/search/?q=" + encodeURIComponent(q + " " + sch) + "&sort=new"])],
      ["X (Twitter)", ["need a sublease", "looking for apartment"].map((q) => [q, "https://x.com/search?f=live&q=" + encodeURIComponent(q + " " + c.city)])],
      ["Instagram", [[sch + " housing", "https://www.instagram.com/explore/search/keyword/?q=" + encodeURIComponent(sch + " housing")], [sch + " roommates", "https://www.instagram.com/explore/search/keyword/?q=" + encodeURIComponent(sch + " roommates")]]],
    ];
    const n = leadCount();
    return `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Lead Finder</span><h2>Find students who need a place right now</h2><p>These are ready-made searches for ${esc(c.city)}. Open one, look for posts from people asking for housing, then comment or message them with the reply below. Facebook doesn't let outside tools read group posts, so we open the right search for you instead.</p></div>
      <div class="wr-finder">${rows.map(([t, links]) => `<div class="wr-find"><h4>${esc(t)}</h4><p>${links.map(([q, u]) => `<a class="wr-find-link" href="${esc(u)}" target="_blank" rel="noopener">${esc(q)} ↗</a>`).join("")}</p></div>`).join("")}</div>
      <div class="wr-tally"><div><strong>${n}</strong><span>students contacted</span></div><button class="btn btn-primary" type="button" data-lf="+">I contacted someone</button><button class="btn btn-ghost" type="button" data-lf="-"${n ? "" : " disabled"}>Undo</button></div></div>
    <div class="wr-panel"><h3>Reply templates</h3>${copyCard("lf_comment", "Comment under their post", `Hi ${"!"} I have a ${l.bedrooms === 0 ? "studio" : l.bedrooms + "-bedroom"} near ${sch} at ${money(l.rent)}/mo, available ${dateText(l.startDate)}. Photos and details here: ${k.url}`)}${copyCard("lf_dm", "Direct message", `Hi! I saw you're looking for a place. I'm leaving mine early: ${k.url}. It's ${money(l.rent)}/mo and ${l.furnished === "yes" ? "furnished" : "available"} ${dateText(l.startDate)} to ${dateText(l.endDate)}. Want to tour this week, in person or on video?`)}${copyCard("lf_tour", "Tour invite", k.reply)}<p class="fineprint">Be friendly, never spammy, and follow each group's rules. Use the person's name when you can.</p></div>`;
  };

  // ---------- help ----------
  const helpView = () => {
    const tabs = [["tips", "Tips and tricks"], ["tour", "Tour, sign and hand over"], ["scams", "Scam safety"], ["faq", "FAQ"]];
    let body = "";
    if (helpTab === "tips") body = `<div class="wr-do"><div><h4>Do</h4><ul>${HELP.dos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div><div class="no"><h4>Don't</h4><ul>${HELP.donts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div></div><p class="wr-note"><strong>Found someone?</strong> Open <button class="btn btn-ghost" type="button" data-nav="listing">My Listing</button> and tap Mark as filled.</p>`;
    if (helpTab === "tour") {
      const total = TSH.reduce((a, g) => a + g.items.length, 0), done = TSH.reduce((a, g) => a + g.items.filter(([i]) => doneSet.has(i)).length, 0);
      body = `<p class="wr-note">${done} of ${total} done</p>${TSH.map((g) => `<div class="sl-tsh"><h4>${esc(g.title)}</h4><ul class="wr-tasks">${g.items.map(([i, t]) => taskRow({ id: i, t })).join("")}</ul></div>`).join("")}`;
    }
    if (helpTab === "scams") body = `<h4>Red flags</h4><ul class="wr-flags">${HELP.scams.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p class="wr-note">When in doubt, stop replying and message us at <a href="mailto:support@astroprostudentresourcecenter.com">support@astroprostudentresourcecenter.com</a>.</p>`;
    if (helpTab === "faq") body = HELP.faq.map(([q, a]) => `<details class="wr-faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
    return `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Help Center</span><h2>Tips, tours and answers</h2></div><div class="wr-chips">${tabs.map(([v, t]) => `<button type="button" class="wr-chip${helpTab === v ? " on" : ""}" data-help="${v}">${t}</button>`).join("")}</div>${body}</div>`;
  };

  // ---------- my listing ----------
  const listingView = () => {
    const live = l.status === "live";
    const paid = !!data.paidAt;
    const msLeft = data.expiresAt ? new Date(data.expiresAt).getTime() - Date.now() : 0;
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
    const canRenew = live && !data.renewed && msLeft > 0 && msLeft <= 7 * 86400000;
    return `${canRenew ? `<div class="wr-panel"><h3>Your listing ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}</h3><p>Still need someone? Keep it live 30 more days, free. One time per listing.</p><p><button class="btn btn-primary" type="button" data-renew>Keep my listing live 30 more days</button> <span class="sl-msg" id="slRenewMsg" hidden></span></p></div>` : ""}
      <div class="wr-panel sl-actions"><div class="wr-ph"><span class="wr-eyebrow">My listing</span><h2>Manage your listing</h2><p>${esc(l.title)} · ${money(l.rent)}/mo · ${l.status === "live" && data.expiresAt ? "live until " + new Date(data.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : esc(l.status)}</p></div>
      <p class="wr-actions"><a class="btn btn-ghost" href="sublease-listing.html?id=${esc(l.id)}">View public page</a><button class="btn btn-ghost" data-edit type="button">Edit listing</button>${live ? '<button class="btn btn-ghost" data-status="paused" type="button">Pause listing</button>' : ""}${l.status === "paused" ? '<button class="btn btn-ghost" data-status="live" type="button">Turn back on</button>' : ""}${["live", "paused"].includes(l.status) ? '<button class="btn btn-primary" data-status="filled" type="button">Mark as filled</button>' : ""}<button class="btn btn-ghost sl-danger" data-delete type="button">Delete listing</button></p><p class="sl-msg" id="slActMsg" hidden></p></div>
      <div class="wr-panel"><h3>Share your listing</h3>${shareBar(k.url, l.title + " | " + money(l.rent) + "/mo")}<div class="sl-share"><input readonly aria-label="Your public listing link" value="${esc(k.url)}"><button class="btn btn-ghost" type="button" data-copy="url">Copy link</button></div></div>
      <div class="wr-panel"><h3>Your account</h3><p>Signed in as <strong>${esc(data.ownerEmail || "you")}</strong></p><label class="wr-check wr-confirm"><input type="checkbox" data-nudge${data.nudge === false ? "" : " checked"}><span>Email me a short daily list of what to do next</span></label><div class="sl-pw"><label for="slPw"><strong>Log in with a password</strong></label><p class="fineprint">Optional. Set one and you can log in from any device at the Log in page, or keep using an emailed code.</p><div class="sl-pw-row"><input id="slPw" type="password" autocomplete="new-password" minlength="8" maxlength="100" placeholder="At least 8 characters"><button class="btn btn-ghost" type="button" data-setpw>Save password</button></div><p class="sl-msg" id="slPwMsg" role="status" hidden></p></div><p class="wr-actions"><button class="btn btn-ghost" type="button" data-copy-private>Copy my private link</button><button class="btn btn-primary" type="button" data-signout>Sign out</button></p><p class="fineprint">Tip: add this page to your phone's home screen to use it like an app. In your browser menu, choose Add to Home Screen or Install.</p></div>`;
  };

  // ---------- listing coach ----------
  const coachView = () => {
    const fl = loadFl();
    const checks = coachChecks({ l, fl, posted: postedCount(), descLen: String(l.description || "").length });
    const score = checks.reduce((t, x) => t + x.got, 0);
    const grade = score >= 85 ? "Excellent" : score >= 65 ? "Good, a few fixes left" : score >= 40 ? "Needs work" : "Just getting started";
    const views = data.views || 0, leads = data.leads.length;
    const reads = [];
    if (views >= 40 && !leads) reads.push("People are looking but not writing. That usually means the price, photos or description. Try dropping the rent $25 to $50, adding a perk, and improving your first photo.");
    if (views < 20 && rawDay() >= 4) reads.push("Not many people are seeing your listing yet. Post on more platforms and share your link. Open Platforms.");
    if (views >= 20 && leads) reads.push("Your listing is getting attention and replies. Answer within a few hours and offer two tour times.");
    if (!reads.length) reads.push("Keep posting and answering fast. Check back as your views come in and this will tell you what to change.");
    const fixBtn = (c2) => ({ edit: `<button class="btn btn-ghost" type="button" data-go="listing:edit">Fix it</button>`, marketing: `<button class="btn btn-ghost" type="button" data-nav="marketing" data-mkt="flyers">Fix it</button>`, landlord: `<button class="btn btn-ghost" type="button" data-nav="landlord">Fix it</button>`, platforms: `<button class="btn btn-ghost" type="button" data-nav="platforms">Fix it</button>` }[c2] || "");
    return `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Listing Coach</span><h2>Your listing score: ${score} / 100</h2><p>${grade}. Each item below shows what to change to get more replies.</p></div><div class="wr-score"><i></i></div>
      <ul class="wr-checks">${checks.map((c2) => `<li class="${c2.ok ? "ok" : "todo"}"><span class="wr-dot">${c2.ok ? "✓" : "!"}</span><div><strong>${esc(c2.title)}</strong> <em>${c2.got}/${c2.pts}</em><p>${esc(c2.tip)}</p></div>${c2.ok ? "" : fixBtn(c2.fix)}</li>`).join("")}</ul></div>
      <div class="wr-panel"><h3>What your numbers say</h3><p>${views} view${views === 1 ? "" : "s"} · ${leads} message${leads === 1 ? "" : "s"} · ${data.shares || 0} share${data.shares === 1 ? "" : "s"}</p>${reads.map((r) => `<p class="wr-note">${esc(r)}</p>`).join("")}</div>`;
  };
  let openGuide = null;
  const learnView = () => `<div class="wr-panel"><div class="wr-ph"><span class="wr-eyebrow">Learn</span><h2>Short guides for first-time subleasers</h2><p>No experience needed. Each guide takes a couple of minutes.</p></div>${GUIDES.map(([gid, t, mins, paras]) => `<details class="wr-faq" data-guide="${gid}"${openGuide === gid ? " open" : ""}><summary>${esc(t)} <small>${mins}</small></summary>${paras.map((p2) => `<p>${esc(p2)}</p>`).join("")}</details>`).join("")}</div>`;

  // ---------- chrome around the center ----------
  const banners = () => {
    const pending = !data.paidAt && ["pending_payment", "expired"].includes(l.status);
    let out = "";
    if (l.status === "filled") out += `<div class="callout sl-win"><h2>Congrats, you found someone! 🎉</h2>${data.outcome ? "<p>Thanks for telling us. You're all set.</p>" : `<form id="slOutForm" class="sl-form"><p>One quick question to help the next student.</p><div class="field"><label for="out_via">Where did you find them?</label><select id="out_via" name="foundVia"><option value="astropro">Through my AstroPro listing or message</option><option value="elsewhere">Somewhere else (Facebook, a friend, my landlord...)</option></select></div><div class="field"><label for="out_quote">Anything you'd tell the next student? (optional)</label><textarea id="out_quote" name="quote" rows="3" maxlength="600" placeholder="What worked, what didn't..."></textarea></div><label class="checkbox-label"><input type="checkbox" name="shareOk"><span>You can share my comment (first name only) on the site.</span></label><p><button class="btn btn-primary" type="submit">Send</button></p><p class="sl-msg" id="slOutMsg" hidden></p></form>`}</div>`;
    const freeTier = data.tier === "free" && !data.paidAt && l.status === "live";
    const postTier = data.tier === "post" && l.status === "live";
    if (pending || freeTier || postTier) {
      const pb = h.payBase;
      const u = new URL("https://www.paypal.com/cgi-bin/webscr");
      u.searchParams.set("cmd", "_xclick");  u.searchParams.set("landing_page", "Billing"); u.searchParams.set("business", pb.business);
      u.searchParams.set("item_name", "Sublease War Room listing — " + l.marketName); u.searchParams.set("item_number", l.id);
      u.searchParams.set("amount", Number(pb.price).toFixed(2)); u.searchParams.set("currency_code", "USD"); u.searchParams.set("no_shipping", "1");
      u.searchParams.set("return", location.origin + "/sublease-manage.html?paid=1#" + id + "." + saved);
      if (freeTier) out += `<div class="callout sl-upsell"><h2>Want more students to see it?</h2><p>Join the Sublease War Room and we will:</p><ul><li><strong>Post your listing on the AstroPro Facebook page</strong></li><li><strong>Share it into the student groups near your campus</strong></li><li>Open your ready-to-post ads, flyers, landlord emails and 30-day game plan</li></ul><p><a class="btn btn-primary" href="sublease-upgrade.html#${esc(id)}.${esc(saved)}">Choose a plan</a></p><p class="fineprint">One-time payment on PayPal. No subscription.</p></div>`;
      else if (postTier) out += `<div class="callout sl-upsell"><h2>Want the full War Room?</h2><p>You are on the Post plan: your listing is live and we post it on our Facebook page and in the student groups. Upgrade for the difference and open the whole toolkit:</p><ul><li>Access to 22 other platforms</li><li>Landlord management: weekly emails to your landlord</li><li>Your 30-day sublease strategy</li><li>Listing Coach and Lead Finder</li></ul><p><a class="btn btn-primary" href="sublease-upgrade.html?from=post#${esc(id)}.${esc(saved)}">Upgrade to the War Room</a></p><p class="fineprint">One-time payment on PayPal. No subscription.</p></div>`;
      else out += `<div class="callout"><h2>${l.status === "expired" ? "Bring your listing back" : "Publish your listing"}</h2><p>${l.status === "expired" ? "Your listing ended." : "Your listing is saved but not live yet."} Choose a plan and it goes live for 60 days as soon as your payment is confirmed. Your reference code is <code>${esc(l.id)}</code>.</p><p><a class="btn btn-primary" href="sublease-upgrade.html#${esc(id)}.${esc(saved)}">Choose my plan</a></p></div>`;
    }
    return out;
  };
  const badge = (v) => {
    if (v === "messages") return data.leads.length;
    if (v === "today") { const dn = dayNum(); const n = PLAN.filter((d) => d.d <= dn).flatMap((d) => d.tasks).filter((t) => !isDone(t)).length; return n; }
    return 0;
  };
  const GROUPS = [["1", "Start here", ["today"]], ["2", "Get it seen", ["coach", "platforms", "marketing", "leads"]], ["3", "Handle interest", ["messages", "landlord"]], ["4", "Close and manage", ["help", "learn", "listing"]]];
  const nav = () => `<nav class="wr-nav" aria-label="War Room centers">${GROUPS.map(([n, t, vs]) => `<p class="wr-nav-h"><i>${n}</i>${t}</p>${vs.map((v) => { const label = NAV.find((x) => x[0] === v)[1]; return `<button type="button" class="wr-nav-btn${view === v ? " on" : ""}" data-nav="${v}"${view === v ? ' aria-current="page"' : ""}>${icon(v)}<span>${label}</span>${badge(v) ? `<b>${badge(v)}</b>` : ""}</button>`; }).join("")}`).join("")}</nav>`;

  const center = () => ({ coach: coachView, learn: learnView, today: todayView, messages: messagesView, platforms: platformsView, marketing: marketingView, landlord: landlordView, leads: leadsView, help: helpView, listing: listingView }[view] || todayView)();

  // ---------- flyers (drawn on a canvas from the listing) ----------
  const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const rr = (x, a, b, w, hh, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + hh, r); x.arcTo(a + w, b + hh, a, b + hh, r); x.arcTo(a, b + hh, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
  const cover = (x, img, a, b, w, hh, r) => { x.save(); rr(x, a, b, w, hh, r); x.clip(); const s = Math.max(w / img.width, hh / img.height); x.drawImage(img, a + (w - img.width * s) / 2, b + (hh - img.height * s) / 2, img.width * s, img.height * s); x.restore(); };
  const wrapText = (x, text, a, b, maxW, lh, maxLines) => {
    const words = String(text).split(/\s+/); let line = "", lines = [];
    for (const w of words) { const t = line ? line + " " + w : w; if (x.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); let last = lines[maxLines - 1]; while (x.measureText(last + "…").width > maxW && last.length) last = last.slice(0, -1); lines[maxLines - 1] = last.trimEnd() + "…"; }
    lines.forEach((t, i) => x.fillText(t, a, b + i * lh));
    return b + lines.length * lh;
  };
  const clip = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
  const flKey = "astropro.wr.flyer." + id;
  const loadFl = () => { try { return JSON.parse(fetchStore(flKey) || "{}"); } catch { return {}; } };
  const grad = (x, y0, y1, c0, c1, W, a = 0) => { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); x.fillStyle = g; x.fillRect(a, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
  const drawFlyer = async (kind) => {
    if (flyers[kind]) return flyers[kind];
    try { await Promise.all([document.fonts.load("800 40px Sora"), document.fonts.load("500 20px 'Work Sans'"), document.fonts.load("700 20px 'Work Sans'")]); } catch {}
    const photos = (await Promise.all(Array.from({ length: Math.min(l.photos || 0, 4) }, (_, i) => loadImg("/api/sublease/photo/" + l.id + "/" + i)))).filter(Boolean);
    const fl = loadFl();
    const phone = (fl.phone || "").trim(), mail = (fl.email ?? data.ownerEmail ?? "").trim(), special = (fl.special || "").trim();
    const who = (l.ownerName || "").split(" ")[0];
    const [W, H] = kind === "flyer" ? [1275, 1650] : kind === "story" ? [1080, 1920] : [1080, 1080];
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const x = cv.getContext("2d"); x.textBaseline = "alphabetic";
    const NAVY = "#172447", ORANGE = "#E77B25", IVORY = "#FBFAF6", INK = "#1d2540", GREY = "#5A6480";
    const bed = l.bedrooms === 0 ? "Studio" : l.bedrooms + " Bed · " + l.bathrooms + " Bath";
    const tag = { sublease: "SUBLEASE", relet: "LEASE TAKEOVER", assignment: "LEASE TAKEOVER" }[l.type] || "SUBLEASE";
    const where = [l.area, c.city + (c.st ? ", " + c.st : "")].filter(Boolean).join(" · ");
    const dates = dateText(l.startDate) + " – " + dateText(l.endDate);
    const font = (w, px, f = "Sora") => (x.font = w + " " + px + "px " + (f === "Sora" ? "Sora, sans-serif" : "'Work Sans', sans-serif"));
    const pill = (txt, a, b, px, bg, fg, padX = 26) => { font(700, px, "W"); const w = x.measureText(txt).width + padX * 2, hh = px * 2.1; x.fillStyle = bg; rr(x, a, b, w, hh, hh / 2); x.fill(); x.fillStyle = fg; x.fillText(txt, a + padX, b + hh / 2 + px * 0.35); return w; };
    const photoOr = (img, a, b, w, hh, r) => { if (img) cover(x, img, a, b, w, hh, r); else { x.save(); rr(x, a, b, w, hh, r); x.clip(); grad(x, b, b + hh, "#22356b", NAVY, w, a); x.restore(); x.fillStyle = "rgba(255,255,255,.9)"; font(800, Math.min(60, w / 9)); x.textAlign = "center"; x.fillText(c.city.toUpperCase(), a + w / 2, b + hh / 2 + 18); x.textAlign = "left"; } };
    const priceBadge = (right, top, s) => { const t = money(l.rent); font(800, 74 * s); const w1 = x.measureText(t).width; font(600, 28 * s, "W"); const w2 = x.measureText("per month").width; const w = Math.max(w1, w2) + 60 * s, hh = 130 * s, a = right - w; x.save(); x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 24; x.shadowOffsetY = 8; x.fillStyle = ORANGE; rr(x, a, top, w, hh, 22 * s); x.fill(); x.restore(); x.fillStyle = NAVY; x.textAlign = "center"; font(800, 74 * s); x.fillText(t, a + w / 2, top + 80 * s); font(600, 28 * s, "W"); x.fillText("per month", a + w / 2, top + 114 * s); x.textAlign = "left"; };
    const specialBanner = (a, b, w, px) => { if (!special) return 0; const txt = clip(special, 64); font(800, px); const hh = px * 2.5; x.fillStyle = "#fff"; rr(x, a, b, w, hh, 16); x.fill(); x.fillStyle = ORANGE; rr(x, a, b, 12, hh, 6); x.fill(); font(800, px * .62, "W"); x.fillStyle = ORANGE; x.fillText("SPECIAL OFFER", a + 34, b + hh * .38); font(800, px); x.fillStyle = NAVY; x.fillText(clip(txt, Math.floor(w / (px * .55))), a + 34, b + hh * .78); return hh; };
    const contact = (a, b, w, hh, dark) => {
      x.fillStyle = dark ? NAVY : IVORY; rr(x, a, b, w, hh, 0); x.fill();
      const fg = dark ? "#fff" : NAVY;
      x.fillStyle = ORANGE; font(800, Math.min(30, hh * .17), "W"); x.fillText(("INTERESTED? CONTACT" + (who ? " " + who.toUpperCase() : " ME")), a + 56, b + hh * .27);
      x.fillStyle = fg; const big = Math.min(54, hh * .3);
      const lines = [phone && ["phone", phone], mail && ["mail", mail]].filter(Boolean);
      if (!lines.length) { font(800, big); x.fillText("Message me to book a tour", a + 56, b + hh * .66); }
      lines.forEach(([t, v], i) => { const y = b + hh * (lines.length === 1 ? .68 : .55) + i * big * 1.25; x.fillStyle = ORANGE; x.beginPath(); x.arc(a + 76, y - big * .3, 16, 0, 7); x.fill(); x.strokeStyle = NAVY; x.lineWidth = 2.6; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath(); if (t === "phone") { x.moveTo(a + 70, y - big * .3 - 8); x.lineTo(a + 70, y - big * .3 + 8); x.lineTo(a + 82, y - big * .3 + 8); x.lineTo(a + 82, y - big * .3 - 8); x.closePath(); } else { x.rect(a + 67, y - big * .3 - 7, 18, 14); x.moveTo(a + 67, y - big * .3 - 7); x.lineTo(a + 76, y - big * .3 + 1); x.lineTo(a + 85, y - big * .3 - 7); } x.stroke(); x.fillStyle = fg; font(800, big); x.fillText(clip(v, 34), a + 112, y); });
    };
    const factCards = (a, b, w, items) => { const gap = 14, cw = (w - gap * (items.length - 1)) / items.length; items.forEach(([lab, val], i) => { const fx = a + i * (cw + gap); x.fillStyle = "#fff"; rr(x, fx, b, cw, 112, 16); x.fill(); x.strokeStyle = "#E3E0D6"; x.lineWidth = 2; x.stroke(); x.fillStyle = GREY; font(700, 19, "W"); x.fillText(lab, fx + 20, b + 40); x.fillStyle = NAVY; font(800, 27); x.fillText(clip(val, Math.floor(cw / 15.5)), fx + 20, b + 84); }); };
    const facts = [["LAYOUT", bed], ["AVAILABLE", dateText(l.startDate)], ["FURNISHED", { yes: "Yes", no: "No", partly: "Partly" }[l.furnished] || "—"], ["UTILITIES", { yes: "Included", some: "Some included", no: "Not included" }[l.utilities] || "—"]];
    const perks = [l.furnished === "yes" && "Fully furnished", l.utilities === "yes" && "Utilities included", l.permission === "approved" && "Landlord approved", l.deposit ? money(l.deposit) + " deposit" : "No deposit required", "Tours in person or by video"].filter(Boolean);
    x.fillStyle = IVORY; x.fillRect(0, 0, W, H);
    if (kind === "flyer") {
      photoOr(photos[0], 0, 0, W, 740, 0); grad(x, 330, 740, "rgba(23,36,71,0)", "rgba(23,36,71,.92)", W);
      pill(tag, 56, 52, 24, "rgba(255,255,255,.95)", NAVY); priceBadge(W - 56, 48, 1);
      x.fillStyle = "#fff"; font(800, 70); let y = wrapText(x, l.title, 56, 560, W - 112, 80, 2);
      x.fillStyle = "#FFD9B8"; font(600, 32, "W"); x.fillText(clip(where, 62), 56, y + 12);
      let top = 800;
      if (special) { const hh = specialBanner(56, 712, W - 112, 36); top = 712 + hh + 24; } else top = 768;
      const th = photos.length > 1 ? 190 : 0;
      if (th) { const n = Math.min(3, photos.length - 1), gap = 16, tw = (W - 112 - gap * (n - 1)) / n; for (let i = 0; i < n; i++) cover(x, photos[i + 1], 56 + i * (tw + gap), top, tw, th, 16); top += th + 24; }
      factCards(56, top, W - 112, facts); top += 112 + 34;
      const bottom = 1420;
      x.fillStyle = NAVY; font(800, 32); x.fillText("Why you'll love it", 56, top + 30);
      perks.slice(0, 4).forEach((t, i) => { const py = top + 80 + i * 44; x.fillStyle = ORANGE; x.beginPath(); x.arc(70, py - 9, 9, 0, 7); x.fill(); x.fillStyle = INK; font(500, 28, "W"); x.fillText(t, 96, py); });
      const dx = 640; x.fillStyle = INK; font(500, 26, "W"); wrapText(x, String(l.description || "").replace(/\s+/g, " "), dx, top + 30, W - 56 - dx, 38, Math.max(3, Math.floor((bottom - top - 40) / 38)));
      contact(0, 1440, W, 210, true);
    } else if (kind === "story") {
      photoOr(photos[0], 0, 0, W, 1120, 0); grad(x, 560, 1120, "rgba(23,36,71,0)", "rgba(23,36,71,.95)", W); grad(x, 0, 220, "rgba(0,0,0,.35)", "rgba(0,0,0,0)", W);
      pill(tag, 56, 80, 30, "rgba(255,255,255,.95)", NAVY); priceBadge(W - 56, 70, 1.15);
      x.fillStyle = "#fff"; font(800, 82); let y = wrapText(x, l.title, 56, 900, W - 112, 92, 3);
      x.fillStyle = "#FFD9B8"; font(600, 36, "W"); x.fillText(clip(where, 52), 56, y + 14);
      x.fillStyle = NAVY; x.fillRect(0, 1120, W, H - 1120); x.fillStyle = IVORY; x.fillRect(0, 1120, W, H - 1120);
      let top = 1150;
      if (special) { const hh = specialBanner(56, top, W - 112, 40); top += hh + 24; }
      if (photos.length > 1) { const n = Math.min(3, photos.length - 1), gap = 14, tw = (W - 112 - gap * (n - 1)) / n; for (let i = 0; i < n; i++) cover(x, photos[i + 1], 56 + i * (tw + gap), top, tw, 190, 16); top += 190 + 24; }
      const chips = [bed, dates, l.furnished === "yes" && "Furnished", l.utilities === "yes" && "Utilities included"].filter(Boolean);
      let cx = 56, cy = top; chips.forEach((t) => { font(700, 30, "W"); const w = x.measureText(t).width + 48; if (cx + w > W - 56) { cx = 56; cy += 76; } x.fillStyle = "#fff"; rr(x, cx, cy, w, 60, 30); x.fill(); x.strokeStyle = "#E3E0D6"; x.lineWidth = 2; x.stroke(); x.fillStyle = NAVY; x.fillText(t, cx + 24, cy + 40); cx += w + 12; });
      contact(0, H - 300, W, 300, true);
    } else {
      photoOr(photos[0], 0, 0, W, 600, 0); grad(x, 300, 600, "rgba(23,36,71,0)", "rgba(23,36,71,.9)", W);
      pill(tag, 48, 44, 22, "rgba(255,255,255,.95)", NAVY); priceBadge(W - 48, 40, .85);
      x.fillStyle = "#fff"; font(800, 56); let y = wrapText(x, l.title, 48, 500, W - 96, 64, 2);
      x.fillStyle = "#FFD9B8"; font(600, 28, "W"); x.fillText(clip(where, 60), 48, y + 8);
      let top = 626;
      if (special) { const hh = specialBanner(48, top, W - 96, 32); top += hh + 20; }
      x.fillStyle = NAVY; font(800, 34); x.fillText(bed + " · " + dates, 48, top + 36);
      x.fillStyle = INK; font(500, 27, "W"); perks.slice(0, 3).forEach((t, i) => { x.fillStyle = ORANGE; x.beginPath(); x.arc(58, top + 84 + i * 40 - 8, 8, 0, 7); x.fill(); x.fillStyle = INK; x.fillText(t, 80, top + 84 + i * 40); });
      contact(0, H - 220, W, 220, true);
    }
    flyers[kind] = cv;
    return cv;
  };
  const paintFlyers = async () => {
    for (const box of $$("[data-flyer]", dash)) {
      const kind = box.dataset.flyer;
      try {
        const cv = await drawFlyer(kind);
        const img = new Image(); img.alt = kind + " preview"; img.src = cv.toDataURL("image/png"); img.className = "wr-flyer-img";
        box.replaceChildren(img);
      } catch { box.textContent = "We couldn't build this image. Try again."; }
    }
  };
  const download = async (kind) => {
    const cv = await drawFlyer(kind);
    cv.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "my-sublease-" + kind + ".png"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
  };
  const printFlyer = async (kind) => {
    const cv = await drawFlyer(kind);
    cv.toBlob((b) => { const u = URL.createObjectURL(b); const w = window.open(u, "_blank"); if (!w) { say($("#slActMsg"), "Allow pop-ups to print, or download the image and print it."); } });
  };

  // ---------- paint ----------
  const freeDash = () => {
    const msLeft = data.expiresAt ? new Date(data.expiresAt).getTime() - Date.now() : 0;
    const daysLeft = Math.max(0, Math.ceil(msLeft / 86400000));
    const canRenew = !data.renewed && msLeft > 0 && msLeft <= 7 * 86400000;
    return `<div class="wr">${banners()}${canRenew ? `<div class="wr-panel"><h3>Your listing ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}</h3><p>Still need someone? Keep it live 30 more days, free. One time per listing.</p><p><button class="btn btn-primary" type="button" data-renew>Keep my listing live 30 more days</button> <span class="sl-msg" id="slRenewMsg" hidden></span></p></div>` : ""}<div class="wr-panel sl-actions"><div class="wr-ph"><span class="wr-eyebrow">${data.tier === "post" ? "Post plan" : "Free listing"}</span><h2>${esc(l.title)}</h2><p>${money(l.rent)}/mo · live until ${new Date(data.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · ${data.views || 0} views · ${data.leads.length} message${data.leads.length === 1 ? "" : "s"}</p></div><p class="wr-actions"><a class="btn btn-ghost" href="sublease-listing.html?id=${esc(l.id)}">View public page</a><button class="btn btn-ghost" data-status="paused" type="button">Pause listing</button><button class="btn btn-primary" data-status="filled" type="button">Mark as filled</button><button class="btn btn-ghost sl-danger" data-delete type="button">Delete listing</button></p><p class="sl-msg" id="slActMsg" hidden></p></div>${messagesView()}</div>`;
  };
  const paint = () => {
    // Free listings get a small dashboard: the listing, its messages and the upgrade offer.
    if (((data.tier === "free" && !data.paidAt) || data.tier === "post") && ["live", "filled", "paused"].includes(l.status)) { dash.innerHTML = freeDash(); wireShare(dash); return; }
    // Nothing in the War Room opens until the listing has been paid for.
    if (!data.paidAt && ["pending_payment", "expired"].includes(l.status)) {
      dash.innerHTML = `<div class="wr"><div class="callout"><h2>Your War Room is locked</h2><p><strong>Already paid? Please don't pay again.</strong> It unlocks once your payment is confirmed and we'll email you. Reload this page to check.</p></div>${banners()}</div>`;
      return;
    }
    dash.innerHTML = `<div class="wr">${commandCenter()}${banners()}<div class="wr-shell">${nav()}<main class="wr-main" id="wrMain" tabindex="-1">${center()}</main></div></div>`;
    $$("[data-w]", dash).forEach((e) => { e.style.width = Math.max(0, Math.min(100, Number(e.dataset.w))) + "%"; });
    $$(".wr-score i", dash).forEach((e) => { const m = /(\d+) \/ 100/.exec($(".wr-ph h2", dash)?.textContent || ""); e.style.width = (m ? m[1] : 0) + "%"; });
    $$("[data-ring]", dash).forEach((e) => e.style.setProperty("--pd", Math.max(0, Math.min(100, Number(e.dataset.ring))) + "%"));
    wireShare(dash);
    if (view === "marketing" && mktTab === "flyers") paintFlyers();
    const cc = $(".wr-cc", dash), mn = $(".wr-mini", dash);
    if (cc && mn) { const upd = () => { mn.hidden = cc.getBoundingClientRect().bottom > 0; }; if (scrollFn) window.removeEventListener("scroll", scrollFn); scrollFn = upd; window.addEventListener("scroll", upd, { passive: true }); upd(); }
  };
  const go = (to, scroll = true) => {
    if (to.startsWith("plat:")) { view = "platforms"; sub = to.slice(5); platKind = "all"; }
    else if (to === "ll") view = "landlord";
    else if (to === "mkt:flyer") { view = "marketing"; mktTab = "flyers"; }
    else if (to === "mkt:posts") { view = "marketing"; mktTab = "posts"; }
    else if (to === "leads") view = "leads";
    else if (to === "msgs") view = "messages";
    else if (to.startsWith("help:")) { view = "help"; helpTab = to.slice(5); }
    else if (to === "listing:edit") { view = "listing"; }
    else if (to === "listing:share") { view = "listing"; }
    store("astropro.wr.view." + id, view);
    paint();
    if (to === "listing:edit") $("[data-edit]", dash)?.click();
    if (scroll) { const m = $("#wrMain", dash); (to.startsWith("plat:") ? $("#wrPlat", dash) || m : m)?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };

  // ---------- events (one delegated listener) ----------
  const keyText = (key) => edits[key] ?? texts[key] ?? "";
  dash.addEventListener("click", async (ev) => {
    const t = ev.target.closest("button, a, summary");
    if (!t || !dash.contains(t)) return;
    const d = t.dataset;
    if (d.nav) { view = d.nav; sub = null; if (d.mkt) mktTab = d.mkt; store("astropro.wr.view." + id, view); paint(); $("#wrMain", dash)?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (d.appx !== undefined) { store("astropro.wr.app", "1"); paint(); return; }
    if (d.top !== undefined) return window.scrollTo({ top: 0, behavior: "smooth" });
    if (d.go) return go(d.go);
    if (d.kind) { platKind = d.kind; sub = null; paint(); return; }
    if (d.plat) { sub = d.plat; paint(); $("#wrPlat", dash)?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    if (d.mkt) { mktTab = d.mkt; paint(); return; }
    if (d.help) { helpTab = d.help; paint(); return; }
    if (d.mode) { d.mode === "manual" ? doneSet.add("ll_manual") : doneSet.delete("ll_manual"); persist(); paint(); return; }
    if (d.togglePlan !== undefined) { showPlan = !showPlan; paint(); return; }
    if (d.dl) return download(d.dl);
    if (d.print) return printFlyer(d.print);
    if (d.lf) { if (d.lf === "+") { for (let i = 1; i <= 150; i++) if (!doneSet.has("lf" + i)) { doneSet.add("lf" + i); break; } } else { for (let i = 150; i >= 1; i--) if (doneSet.has("lf" + i)) { doneSet.delete("lf" + i); break; } } persist(); paint(); return; }
    if (d.open) {
      const p = plats.find((x) => x.id === d.open); if (!p) return;
      pingShare(k.url);
      const copied = copyText(keyText(p.copy));
      window.open(p.url, "_blank", "noopener");
      const m = $("[data-open-msg]", dash);
      copied.then((ok) => say(m, ok ? "Copied! Paste it into the page that just opened, add your photos, and post. Then tick 'I posted here'." : "Couldn't copy automatically. Tap Copy the text only, then paste it into the site.", ok));
      return;
    }
    if (d.copy) { const ok = await copyText(d.copy === "url" ? k.url : keyText(d.copy)); t.textContent = ok ? "Copied" : "Select and copy"; return; }
    if (t.matches("[data-mailto]")) { ev.preventDefault(); const tpl = llTemplates(l, k).find((x) => x.id === d.mailto); const body = edits["ll_" + d.mailto] ?? tpl.body; location.href = "mailto:?subject=" + encodeURIComponent(tpl.subject) + "&body=" + encodeURIComponent(body); return; }
    if (d.llsend) {
      const tpl = llTemplates(l, k).find((x) => x.id === d.llsend); const msg = $(`[data-llmsg="${d.llsend}"]`, dash); t.disabled = true;
      try { await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "landlord-send", subject: tpl.subject, text: edits["ll_" + d.llsend] ?? tpl.body }) }); say(msg, "Sent to your landlord. Replies come to you.", true); setTimeout(async () => { await load(); paint(); }, 1500); } catch (e) { t.disabled = false; say(msg, e.message); }
      return;
    }
    if (t.matches("[data-ll-change]")) { const f = $("#slLLForm", dash); if (f) f.hidden = false; return; }
    if (t.matches("[data-ll-stop]")) { try { await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "landlord-stop" }) }); await load(); paint(); } catch {} return; }
    if (t.matches("[data-signout]")) {
      try { if (String(saved).startsWith("s_")) await api("/account/logout", { method: "POST", headers }); } catch {}
      try { Object.keys(localStorage).filter((x) => /^astropro\.sublease\.[a-z0-9]{12}$/.test(x)).forEach((x) => localStorage.removeItem(x)); } catch {}
      store("astropro.sublease.last", undefined); location.replace("sublease-manage.html?signedout=1"); return;
    }
    if (t.matches("[data-setpw]")) {
      const pw = $("#slPw", dash), msg = $("#slPwMsg", dash);
      if (!pw || pw.value.length < 8) { say(msg, "Choose a password with at least 8 characters."); return; }
      t.disabled = true;
      try { await api("/account/password", { method: "POST", headers, body: JSON.stringify({ id, password: pw.value }) }); pw.value = ""; say(msg, "Password saved. You can now log in with it.", true); } catch (e) { say(msg, e.message); }
      t.disabled = false; return;
    }
    if (t.matches("[data-copy-private]")) { const ok = await copyText(location.origin + "/sublease-manage.html#" + id + "." + saved); t.textContent = ok ? "Link copied" : "Copy from the address bar"; return; }
    if (t.matches("[data-renew]")) { t.disabled = true; try { await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "renew" }) }); await load(); paint(); } catch (e) { t.disabled = false; say($("#slRenewMsg"), e.message); } return; }
    if (t.matches("[data-status]")) { try { await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ status: d.status }) }); await load(); paint(); } catch (e) { say($("#slActMsg"), e.message); } return; }
    if (t.matches("[data-delete]")) {
      if (!t.dataset.sure) { t.dataset.sure = "1"; t.textContent = "Click again to delete forever"; return; }
      try { await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "delete" }) }); store("astropro.sublease." + id, undefined); store("astropro.sublease.last", undefined); dash.innerHTML = `<div class="empty-state"><h2>Your listing was deleted.</h2><p>It's gone from the site, along with its photos and messages.</p><p><a class="btn btn-primary" href="sublease-war-room.html">Start a new listing</a></p></div>`; } catch (e) { say($("#slActMsg"), e.message); }
      return;
    }
    if (t.matches("[data-edit]")) editForm(t);
  });
  dash.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.dataset.task) { el.checked ? doneSet.add(el.dataset.task) : doneSet.delete(el.dataset.task); persist(); paint(); }
    if (el.dataset.nudge !== undefined) { data.nudge = el.checked; api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "nudge", on: el.checked }) }).catch(() => {}); }
    if (el.dataset.posted) { el.checked ? doneSet.add("p_" + el.dataset.posted) : doneSet.delete("p_" + el.dataset.posted); persist(); paint(); $("#wrPlat", dash)?.scrollIntoView({ block: "nearest" }); }
  });
  dash.addEventListener("input", (ev) => { const t = ev.target; if (t.dataset && t.dataset.kit) edits[t.dataset.kit] = t.value; });
  dash.addEventListener("submit", async (ev) => {
    const f = ev.target;
    if (f.id === "slLLForm") {
      ev.preventDefault(); const b = $("button[type=submit]", f); b.disabled = true;
      try { const r = await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "landlord", ...Object.fromEntries(new FormData(f).entries()) }) }); say($("#slLLMsg"), r.sentNow ? "Sent! Your landlord has your first check-in. We'll follow up weekly." : "Saved. Your first check-in goes out within the hour.", true); doneSet.delete("ll_manual"); setTimeout(async () => { await load(); paint(); }, 1600); } catch (e) { b.disabled = false; say($("#slLLMsg"), e.message); }
    }
    if (f.id === "wrFlForm") {
      ev.preventDefault(); const v = Object.fromEntries(new FormData(f).entries());
      store(flKey, JSON.stringify({ phone: String(v.phone || "").slice(0, 24), email: String(v.email || "").slice(0, 80), special: String(v.special || "").slice(0, 64) }));
      Object.keys(flyers).forEach((x) => delete flyers[x]); paint();
    }
    if (f.id === "slOutForm") {
      ev.preventDefault(); const v = Object.fromEntries(new FormData(f).entries());
      try { await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "outcome", foundVia: v.foundVia, quote: v.quote, shareOk: v.shareOk === "on" }) }); await load(); paint(); } catch (e) { say($("#slOutMsg"), e.message); }
    }
  });
  const editForm = (btn) => {
    if ($("#slEditForm")) return;
    const f = (name, label, val, type = "text", extra = "") => `<div class="field"><label for="ed_${name}">${label}</label><input id="ed_${name}" name="${name}" type="${type}" value="${esc(val ?? "")}" ${extra}></div>`;
    const sel = (name, label, val, opts) => `<div class="field"><label for="ed_${name}">${label}</label><select id="ed_${name}" name="${name}">${opts.map(([v, t]) => `<option value="${v}"${v === val ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
    const form = document.createElement("form");
    form.id = "slEditForm"; form.className = "sl-form callout"; form.noValidate = true;
    form.innerHTML = `<h3>Edit your listing</h3>${f("title", "Title", l.title, "text", 'maxlength="120"')}${f("area", "Neighborhood or building", l.area, "text", 'maxlength="150"')}${f("rent", "Monthly rent ($)", l.rent, "number", 'min="1"')}${f("deposit", "Deposit ($, optional)", l.deposit || "", "number", 'min="0"')}${f("startDate", "Move-in", l.startDate, "date")}${f("endDate", "Move-out", l.endDate, "date")}${f("bedrooms", "Bedrooms", l.bedrooms, "number", 'min="0"')}${f("bathrooms", "Bathrooms", l.bathrooms, "number", 'min="0.5" step="0.5"')}${sel("furnished", "Furnished", l.furnished, [["yes", "Yes"], ["no", "No"], ["partly", "Partly"]])}${sel("utilities", "Utilities", l.utilities, [["yes", "Included"], ["some", "Some included"], ["no", "Not included"]])}<div class="field"><label for="ed_photos">Replace photos (optional, up to 4)</label><input id="ed_photos" type="file" accept="image/*" multiple><p class="fineprint">Choosing new photos replaces all your current ones.</p></div><div class="field"><label for="ed_description">Description</label><textarea id="ed_description" name="description" rows="8" maxlength="2000">${esc(l.description)}</textarea></div><p class="sl-msg" id="slEditMsg" role="alert" hidden></p><button class="btn btn-primary" type="submit">Save changes</button> <button class="btn btn-ghost" type="button" data-edit-cancel>Cancel</button>`;
    btn.closest(".wr-panel").appendChild(form);
    $("[data-edit-cancel]", form).addEventListener("click", () => form.remove());
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); e.stopPropagation();
      const fields = Object.fromEntries(new FormData(form).entries());
      try {
        const files = [...($("#ed_photos", form)?.files || [])].slice(0, 4);
        if (files.length) { say($("#slEditMsg"), "Saving your photos..."); const sh = []; for (const x of files) sh.push(await shrink(x)); await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "photos", photos: sh }) }); }
        await api("/manage/" + id, { method: "POST", headers, body: JSON.stringify({ action: "edit", fields }) });
        Object.keys(flyers).forEach((x) => delete flyers[x]);
        await load(); paint();
      } catch (err) { say($("#slEditMsg"), err.message); }
    });
  };

  if (await load()) paint();
}
