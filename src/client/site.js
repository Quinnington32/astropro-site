import { createPrivateSession } from "./private-session.js";
import { searchResources, navigationResources } from "./resource-search.js";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const toast = (message) => {
  const el = $("#toast");
  el.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.textContent = "";
  }, 6500);
};
const dateToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(
    new Date(),
  );
for (const a of $$(".desktop-nav a, .mobile-menu a")) {
  if (new URL(a.href).pathname === location.pathname && !a.hash)
    a.setAttribute("aria-current", "page");
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape")
    $$(".mobile-menu[open]").forEach((el) => {
      el.open = false;
      $("summary", el).focus();
    });
});
document.addEventListener("click", (event) => {
  const menu = $(".mobile-menu[open]");
  if (menu && !menu.contains(event.target)) menu.open = false;
});
function setupDirectory() {
  const root = $("[data-directory]");
  if (!root) return;
  const search = $("#directorySearch"),
    category = $("#categoryFilter"),
    status = $("#statusFilter"),
    sort = $("#directorySort");
  const cards = $$(".listing-card", root);
  const isSch = root.dataset.directory === "scholarships" || root.dataset.directory === "internships";
  const noun = root.dataset.directory === "internships" ? "program" : "scholarship";
  const defaultSort = isSch ? "deadline" : "featured";
  let shown = isSch ? Infinity : 12;
  let closingOnly = false;
  const chips = $$("[data-chip]", root);
  const orderOf = new Map(cards.map((c, i) => [c, i]));
  const params = new URLSearchParams(location.search);
  search.value = params.get("q") || "";
  if ([...category.options].some((o) => o.value === params.get("category")))
    category.value = params.get("category");
  if (
    status &&
    [...status.options].some((o) => o.value === params.get("status"))
  )
    status.value = params.get("status");
  if ([...sort.options].some((o) => o.value === params.get("sort")))
    sort.value = params.get("sort");
  const today = dateToday();
  const daysUntil = (iso) =>
    Math.round((Date.parse(iso + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / 86400000);
  if (isSch) {
    let soon = 0;
    cards.forEach((card) => {
      const due = $(".sch-due", card);
      const iso = card.dataset.deadline;
      if (!due || !iso) return;
      const days = daysUntil(iso);
      const left = $("[data-due-left]", due);
      let tone = "open";
      let text = days + " days left";
      if (days < 0) { tone = "closed"; text = "Closed"; }
      else if (days === 0) { tone = "soon"; text = "Due today"; soon++; }
      else if (days === 1) { tone = "soon"; text = "1 day left"; soon++; }
      else if (days <= 14) { tone = "soon"; soon++; }
      else if (days <= 45) { tone = "near"; if (days <= 30) soon++; }
      card.dataset.days = String(days);
      due.classList.add("tone-" + tone);
      if (left) left.textContent = text;
    });
    const sum = $("#dueSummary");
    if (sum && soon) {
      sum.hidden = false;
      sum.textContent = soon + (soon === 1 ? " " + noun + " closes" : " " + noun + "s close") + " in the next 30 days.";
    }
  }
  cards.forEach((card) => {
    if (card.dataset.deadline && card.dataset.deadline < today) {
      card.dataset.status = "closed";
      const badge = $(".status", card);
      if (badge) {
        badge.textContent = "Cycle closed";
        badge.className = "status closed";
      }
    } else if (
      card.dataset.opens &&
      card.dataset.opens <= today &&
      card.dataset.status === "upcoming"
    ) {
      card.dataset.status = "check-sponsor";
      const badge = $(".status", card);
      if (badge) {
        badge.textContent = "Check current cycle";
        badge.className = "status";
      }
    }
  });
  function apply() {
    const terms = search.value
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    let count = 0;
    for (const card of cards) {
      const cat =
        category.value === "all" || card.dataset.category === category.value;
      const match = terms.every((t) => card.dataset.search.includes(t));
      const windowMatch =
        !status ||
        status.value === "all" ||
        (status.value === "not-closed"
          ? card.dataset.status !== "closed"
          : card.dataset.status === status.value);
      const closeMatch =
        !closingOnly ||
        (card.dataset.days !== undefined && card.dataset.days !== "" && +card.dataset.days >= 0 && +card.dataset.days <= 30);
      card.hidden = !(cat && match && windowMatch && closeMatch);
      if (!card.hidden) count++;
    }
    const ordered = [...cards].sort((a, b) => orderOf.get(a) - orderOf.get(b));
    const keyOf = (c) =>
      c.dataset.deadline && c.dataset.deadline < today
        ? "z" + c.dataset.deadline
        : c.dataset.deadline || "9999";
    if (sort.value === "name")
      ordered.sort((a, b) =>
        $("h2", a).textContent.localeCompare($("h2", b).textContent),
      );
    if (sort.value === "deadline")
      ordered.sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
    let displayed = 0;
    for (const card of ordered) {
      if (!card.hidden) card.hidden = ++displayed > shown;
      $("#listingGrid").append(card);
    }
    $("#resultCount").textContent =
      `${count} ${count === 1 ? "result" : "results"}${search.value ? " for “" + search.value.trim() + "”" : ""}${count > shown ? ` · showing ${shown}` : ""}`;
    $("#noResults").hidden = count > 0;
    $("#moreResources").hidden = count <= shown;
    const next = new URLSearchParams();
    if (search.value.trim()) next.set("q", search.value.trim());
    if (category.value !== "all") next.set("category", category.value);
    if (status && status.value !== "all") next.set("status", status.value);
    if (sort.value !== defaultSort) next.set("sort", sort.value);
    chips.forEach((chip) => {
      const on =
        chip.dataset.chip === "closing"
          ? closingOnly
          : chip.dataset.chip.startsWith("cat:")
            ? category.value === chip.dataset.chip.slice(4)
            : !closingOnly && category.value === "all";
      chip.classList.toggle("is-on", on);
      chip.setAttribute("aria-pressed", String(on));
    });
    history.replaceState(
      null,
      "",
      location.pathname + (next.size ? "?" + next : "") + location.hash,
    );
  }
  const changed = () => {
    shown = isSch ? Infinity : 12;
    apply();
  };
  chips.forEach((chip) =>
    chip.addEventListener("click", () => {
      const v = chip.dataset.chip;
      closingOnly = v === "closing";
      category.value = v.startsWith("cat:") ? v.slice(4) : "all";
      changed();
    }),
  );
  search.addEventListener("input", changed);
  category.addEventListener("change", changed);
  sort.addEventListener("change", changed);
  status?.addEventListener("change", changed);
  $("#moreResources").addEventListener("click", () => {
    shown += 12;
    apply();
  });
  $$("[data-reset-filters]").forEach((btn) =>
    btn.addEventListener("click", () => {
      search.value = "";
      category.value = "all";
      if (status) status.value = "all";
      sort.value = defaultSort;
      closingOnly = false;
      shown = 12;
      apply();
      search.focus();
    }),
  );
  apply();
}
function setupMarkets() {
  const root = $("[data-markets]");
  if (!root) return;
  const cards = $$(".market-card"),
    search = $("#marketSearch"),
    sort = $("#marketSort"),
    groups = $("#marketGroups"),
    flat = $("#marketGrid"),
    jump = $(".state-jump");
  const home = new Map(cards.map((c) => [c, c.parentElement]));
  const homeOrder = new Map(cards.map((c, i) => [c, i]));
  // Schools that students added show up in the same list, search and state groups as the built-in markets.
  const addStudentMarkets = (items) => {
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    for (const m of items || []) {
      const href = "housing-" + String(m.id).slice(2) + ".html";
      if (cards.some((c) => c.getAttribute("href") === href)) continue;
      const st = ((/[,\s]([A-Za-z]{2})$/.exec(String(m.name).trim()) || [])[1] || "").toUpperCase();
      const a = document.createElement("a");
      a.className = "market-card";
      a.href = href;
      a.dataset.city = m.name;
      a.dataset.state = st;
      a.dataset.search = `${m.name} ${m.school || ""} ${st} added by students`.toLowerCase();
      a.innerHTML = `<h2>${esc(m.name)}</h2><span class="school">${esc(m.school || "")}</span><span class="link">See available rentals →</span>`;
      let group = groups.querySelector(`[data-state-group="${st || "new"}"]`);
      if (!group) {
        group = document.createElement("section");
        group.className = "state-group";
        group.dataset.stateGroup = st || "new";
        group.innerHTML = `<h2 class="state-heading">${st ? esc(st) : "Added by students"} <span>0</span></h2><div class="market-grid"></div>`;
        groups.append(group);
      }
      const grid = group.querySelector(".market-grid");
      grid.append(a);
      cards.push(a);
      home.set(a, grid);
      homeOrder.set(a, 1e6 + cards.length);
    }
  };
  function apply() {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    cards.forEach((c) => {
      c.hidden = !terms.every((t) => c.dataset.search.includes(t));
      if (!c.hidden) n++;
    });
    const byCity = sort.value === "city";
    if (byCity) {
      [...cards]
        .sort((a, b) => a.dataset.city.localeCompare(b.dataset.city))
        .forEach((c) => flat.append(c));
    } else {
      [...cards]
        .sort((a, b) => homeOrder.get(a) - homeOrder.get(b))
        .forEach((c) => home.get(c).append(c));
    }
    flat.hidden = !byCity;
    groups.hidden = byCity;
    if (jump) jump.hidden = byCity;
    $$(".state-group", groups).forEach((g) => {
      const visible = $$(".market-card:not([hidden])", g).length;
      g.hidden = visible === 0;
      const count = $(".state-heading span", g);
      if (count) count.textContent = visible;
      const chip = jump && $(`[data-jump="${g.dataset.stateGroup}"]`, jump);
      if (chip) chip.hidden = visible === 0;
    });
    $("#marketCount").textContent =
      `${n} ${n === 1 ? "market" : "markets"}${search.value ? " matching “" + search.value.trim() + "”" : ""}`;
    $("#marketEmpty").hidden = n > 0;
  }
  search.addEventListener("input", apply);
  sort.addEventListener("change", apply);
  apply();
  fetch("/api/sublease/markets")
    .then((r) => (r.ok ? r.json() : { items: [] }))
    .then(({ items }) => {
      if (!(items || []).length) return;
      addStudentMarkets(items);
      apply();
    })
    .catch(() => {});
}
const savedKey = "astropro.src.saved.v1";
let saved = new Set(),
  storageOK = true;
try {
  const value = JSON.parse(localStorage.getItem(savedKey) || "[]");
  if (Array.isArray(value))
    saved = new Set(value.filter((x) => typeof x === "string").slice(0, 500));
} catch {
  storageOK = false;
}
function saveState(next) {
  try {
    localStorage.setItem(savedKey, JSON.stringify([...next]));
    saved = next;
    storageOK = true;
    return true;
  } catch {
    storageOK = false;
    toast(
      "Your browser could not save this list. Check storage settings or export your current list.",
    );
    return false;
  }
}
function updateSaveButtons() {
  for (const b of $$("[data-save]")) {
    const on = saved.has(b.dataset.save);
    b.setAttribute("aria-pressed", String(on));
    const name =
      b.getAttribute("aria-label")?.replace(/^(Save|Remove) /, "") ||
      "resource";
    b.setAttribute("aria-label", (on ? "Remove " : "Save ") + name);
    b.innerHTML = `<span aria-hidden="true">${on ? "✓" : "＋"}</span> ${on ? "Saved" : "Save"}`;
  }
  $$("[data-saved-count]").forEach(
    (el) => (el.textContent = saved.size ? `(${saved.size})` : ""),
  );
}
let catalogPromise;
async function catalog() {
  return (catalogPromise ||= fetch(
    new URL("assets/catalog.json", document.baseURI),
  )
    .then((r) => {
      if (!r.ok) throw Error("Catalog unavailable");
      return r.json();
    })
    .catch((err) => {
      catalogPromise = null;
      throw err;
    }));
}
function savedCard(item) {
  const url = item.url;
  const description = String(item.description || "");
  const excerpt =
    description.length > 135
      ? description.slice(0, 132).replace(/\s+\S*$/, "") + "…"
      : description;
  const type =
    {
      housing: "Housing",
      internships: "Internships",
      scholarships: "Scholarships",
      discounts: "Discounts",
      guides: "Guides & support",
    }[item.type] || "Resource";
  const state =
    item.deadline && item.deadline < dateToday()
      ? "closed"
      : item.opens && item.opens > dateToday()
        ? "upcoming"
        : item.status === "open"
          ? "open"
          : "check-sponsor";
  const stateText = {
    closed: "Cycle closed",
    upcoming: "Upcoming",
    open: "Open when reviewed",
    "check-sponsor": "Check current cycle",
  }[state];
  const window = ["scholarships", "internships"].includes(item.type)
    ? `<div class="listing-meta"><span class="status ${state}">${stateText}</span><p>${esc(item.deadlineLabel)}</p></div>`
    : "";
  const save = item.internal
    ? ""
    : `<button type="button" class="save-button" data-save="${esc(item.id)}" aria-label="Save ${esc(item.name)}" aria-pressed="false">＋ Save</button>`;
  const action = item.internal
    ? `<a class="link" href="${esc(url)}">Explore this guide <span aria-hidden="true">→</span></a>`
    : `<a class="link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${item.type === "housing" ? "View property source" : "View official source"} <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span></a>`;
  return `<article class="resource-card listing-card"><div class="card-heading"><p class="tag">${esc(type)}</p>${save}</div><h2><a href="${esc(item.page)}">${esc(item.name)}</a></h2>${item.amount ? `<p class="award">${esc(item.amount)}</p>` : ""}<p class="description">${esc(excerpt)}</p>${window}${item.internal ? "" : `<details class="listing-details"><summary>Details & eligibility</summary><div><p>${esc(description)}</p><p class="review-date">Confirm current terms with the provider.</p></div></details>`}<div class="card-bottom">${action}</div></article>`;
}
function setupResourceSearch() {
  const form = $("#resourceSearchForm");
  if (!form) return;
  const input = $("#resourceSearch"),
    results = $("#resourceSearchResults"),
    count = $("#resourceSearchCount"),
    empty = $("#resourceSearchEmpty"),
    more = $("#moreSearchResults");
  input.value = (new URLSearchParams(location.search).get("q") || "").slice(
    0,
    120,
  );
  let shown = 24,
    operation = 0;
  async function apply() {
    const current = ++operation,
      query = input.value.trim();
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    history.replaceState(
      null,
      "",
      location.pathname + (params.size ? "?" + params : ""),
    );
    more.hidden = true;
    if (!query) {
      results.replaceChildren();
      count.textContent = "";
      empty.hidden = false;
      $("h2", empty).textContent = "What’s on your mind?";
      $("p", empty).textContent =
        "Search a name, interest, school, or city—or choose a category above.";
      return;
    }
    count.textContent = "Searching resources…";
    try {
      const matches = searchResources(
        [...(await catalog()), ...navigationResources],
        query,
      );
      if (current !== operation) return;
      results.innerHTML = matches.slice(0, shown).map(savedCard).join("");
      count.textContent = `${matches.length} ${matches.length === 1 ? "result" : "results"} for “${query}”${matches.length > shown ? ` · showing ${shown}` : ""}`;
      empty.hidden = matches.length > 0;
      $("h2", empty).textContent = "No matches just yet.";
      $("p", empty).textContent =
        "Try a shorter keyword or explore one of the categories above.";
      more.hidden = matches.length <= shown;
      updateSaveButtons();
    } catch {
      if (current !== operation) return;
      count.textContent =
        "We couldn’t load the directory. Try again or choose a category above.";
    }
  }
  input.addEventListener("input", () => {
    shown = 24;
    apply();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    shown = 24;
    apply();
  });
  more.addEventListener("click", () => {
    shown += 24;
    apply();
  });
  apply();
}
async function renderSaved() {
  if (!$("#savedGrid")) return;
  try {
    const items = (await catalog()).filter((x) => saved.has(x.id));
    $("#savedGrid").innerHTML = items.map(savedCard).join("");
    $("#savedEmpty").hidden = items.length > 0;
    $("#savedCount").textContent =
      `${items.length} saved ${items.length === 1 ? "resource" : "resources"}${saved.size > items.length ? " · Some older entries are no longer published." : ""}${storageOK ? "" : " · Browser storage is unavailable."}`;
    updateSaveButtons();
  } catch {
    $("#savedCount").textContent =
      "The resource catalog could not load. Your saved list is still on this device. Reload to try again.";
  }
}
document.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-save]");
  if (!button) return;
  const id = button.dataset.save,
    next = new Set(saved);
  const removing = next.has(id);
  if (removing) next.delete(id);
  else next.add(id);
  if (next.size > 500) {
    toast("Your saved list is full. Export a backup or remove an item first.");
    return;
  }
  if (saveState(next)) {
    updateSaveButtons();
    await renderSaved();
    toast(
      removing
        ? "Removed from this device’s saved list."
        : "Saved on this device.",
    );
  }
});
window.addEventListener("storage", (event) => {
  if (event.key !== savedKey) return;
  try {
    const next = JSON.parse(event.newValue || "[]");
    if (Array.isArray(next)) {
      saved = new Set(next.filter((x) => typeof x === "string").slice(0, 500));
      updateSaveButtons();
      renderSaved();
    }
  } catch {}
});
$("[data-export-saved]")?.addEventListener("click", () => {
  const blob = new Blob(
    [
      JSON.stringify(
        { version: 1, exportedAt: new Date().toISOString(), ids: [...saved] },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "astropro-saved-resources.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("[data-import-saved]")?.addEventListener("click", () =>
  $("#savedImport").click(),
);
$("#savedImport")?.addEventListener("change", async (event) => {
  try {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 64000)
      throw Error("Choose an exported saved list smaller than 64 KB.");
    const data = JSON.parse(await file.text());
    if (
      data.version !== 1 ||
      !Array.isArray(data.ids) ||
      data.ids.length > 500 ||
      !data.ids.every((x) => typeof x === "string" && x.length < 200)
    )
      throw Error("Choose a valid AstroPro saved-list export.");
    const known = new Set((await catalog()).map((x) => x.id)),
      next = new Set([...saved, ...data.ids.filter((id) => known.has(id))]);
    if (next.size > 500)
      throw Error("The combined list is larger than 500 resources.");
    if (saveState(next)) {
      await renderSaved();
      toast(
        "Imported saved resources. Entries no longer published were skipped.",
      );
    }
  } catch (err) {
    toast(
      err instanceof SyntaxError
        ? "That file is not a valid saved-list export."
        : err.message,
    );
  } finally {
    event.target.value = "";
  }
});
$("[data-clear-saved]")?.addEventListener("click", async () => {
  if (!saved.size) return;
  if (
    window.confirm(
      "Clear the saved list on this device? Export a backup first if you want to keep it.",
    )
  ) {
    if (saveState(new Set())) {
      await renderSaved();
      toast("Saved list cleared on this device.");
    }
  }
});
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
async function formDataToPayload(form) {
  const data = {};
  for (const [name, value] of new FormData(form).entries()) {
    if (value instanceof File) {
      if (!value.size) continue;
      data[name + "Name"] = value.name.slice(0, 200);
      data[name + "Mime"] = value.type || "application/octet-stream";
      data[name + "Base64"] = await fileToBase64(value);
    } else {
      data[name] = value;
    }
  }
  return data;
}
function setupForms() {
  for (const form of $$("[data-intake]")) {
    const type = form.dataset.intake,
      status = $(".form-status", form),
      fields = $(".form-fields", form),
      button = $('button[type="submit"]', form),
      buttonText = button.textContent,
      key = "astropro.src.pending." + type;
    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(key) || "null");
      if (pending?.payload && pending?.id) {
        for (const [name, value] of Object.entries(pending.payload)) {
          const input = form.elements.namedItem(name);
          if (input && typeof value === "string" && input.type !== "checkbox")
            input.value = value;
        }
        status.textContent =
          "A previous attempt has no confirmed receipt in this tab. Send the same request again to safely check or complete it.";
      }
    } catch {}
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (button.disabled || !form.reportValidity()) return;
      let data;
      try {
        data = await formDataToPayload(form);
      } catch {
        status.dataset.error = "true";
        status.textContent =
          "We could not read your uploaded file. Try a different file or remove it.";
        status.focus();
        return;
      }
      data.type = type;
      data.consent = data.consent === "yes";
      const canonical = JSON.stringify(data);
      if (!pending || pending.canonical !== canonical)
        pending = { id: crypto.randomUUID(), payload: data, canonical };
      try {
        sessionStorage.setItem(key, JSON.stringify(pending));
      } catch {}
      button.disabled = true;
      button.textContent = "Sending…";
      status.removeAttribute("data-error");
      status.textContent = "Sending your request securely…";
      const controller = new AbortController(),
        timer = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(
          new URL("api/submissions", document.baseURI),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": pending.id,
            },
            body: JSON.stringify({ ...data, requestId: pending.id }),
            signal: controller.signal,
          },
        );
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.receipt)
          throw Error(
            result.error ||
              "We could not confirm your request. Try again with the same details, or contact us by email.",
          );
        const receipt = result.receipt;
        fields.hidden = true;
        const received = {
          listing: [
            "Suggestion received",
            "Thanks for the suggestion. Our team will review the details. Keep this reference if you need to follow up.",
          ],
          mentee: [
            "Interest registered",
            "Your interest is saved for team review. A mentor match depends on availability.",
          ],
          mentor: [
            "Interest registered",
            "Thanks for offering your time. Our team will review your interest and availability.",
          ],
          "data-request": [
            "Request received",
            "Our team will review your request and may contact you to verify your identity.",
          ],
          unsubscribe: [
            "Preference recorded",
            "Your do-not-contact preference is stored for the Student Resource Center. Use the link in an existing email for any separate mailing list.",
          ],
          "scholarship-interest": [
            "You\u2019re on the list",
            "Thanks! We\u2019ll email you first if this opens, plus new scholarships and deadlines. You can unsubscribe any time.",
          ],
          "partner-campaign": [
            "Order received",
            "Thanks! Our team has your campaign details and will follow up by email to confirm timing.",
          ],
        }[type];
        status.innerHTML = `<h3>${received[0]}</h3><p>${received[1]}</p><p class="receipt">Reference: ${esc(receipt)}</p><button type="button" class="btn btn-ghost" data-new-request>Send another request</button>`;
        pending = null;
        try {
          sessionStorage.removeItem(key);
        } catch {}
        status.focus();
        $("[data-new-request]", status).addEventListener("click", () => {
          form.reset();
          fields.hidden = false;
          status.textContent = "";
          $("input:not([type=hidden])", form)?.focus();
        });
      } catch (err) {
        status.dataset.error = "true";
        status.textContent =
          err.name === "AbortError"
            ? "We could not confirm receipt before the connection timed out. Your details are still here. Retry to check the same request safely."
            : err.message;
        status.focus();
      } finally {
        clearTimeout(timer);
        button.disabled = false;
        button.textContent = buttonText;
      }
    });
    const query = new URLSearchParams(location.search);
    if (type === "listing" && query.get("market")) {
      const input = form.elements.namedItem("description");
      if (input && !input.value)
        input.value = "Campus market: " + query.get("market");
    }
  }
}
function randomOrderRef() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  let ref = "";
  for (let i = 0; i < 6; i++)
    ref += chars[Math.floor(Math.random() * chars.length)];
  return "AP-" + ref;
}
function setupPartnerPay() {
  const root = $("[data-partner-pay]");
  if (!root) return;
  const select = $("#partnerMarket", root),
    payLink = $("[data-pay-link]", root),
    continueLink = $("[data-continue-link]", root),
    refOut = $("[data-order-ref]", root),
    business = root.dataset.paypalBusiness,
    price = Number(root.dataset.price) || 0;
  let ref;
  try {
    ref = sessionStorage.getItem("astropro.partner.orderRef");
  } catch {}
  if (!ref) {
    ref = randomOrderRef();
    try {
      sessionStorage.setItem("astropro.partner.orderRef", ref);
    } catch {}
  }
  if (refOut) refOut.textContent = ref;
  const update = () => {
    const option = select.options[select.selectedIndex];
    const marketName = option && option.value ? option.textContent : "";
    const ready = !!(option && option.value);
    if (continueLink) {
      if (ready) {
        const url = new URL(continueLink.dataset.base, location.href);
        url.searchParams.set("market", option.value);
        url.searchParams.set("marketName", marketName);
        url.searchParams.set("orderRef", ref);
        continueLink.href = url.pathname + url.search;
        continueLink.removeAttribute("aria-disabled");
        continueLink.classList.remove("is-disabled");
      } else {
        continueLink.href = "#";
        continueLink.setAttribute("aria-disabled", "true");
        continueLink.classList.add("is-disabled");
      }
    }
    if (payLink && business) {
      if (ready) {
        const url = new URL("https://www.paypal.com/cgi-bin/webscr");
        url.searchParams.set("cmd", "_xclick");  url.searchParams.set("landing_page", "Billing");
        url.searchParams.set("business", business);
        url.searchParams.set(
          "item_name",
          "AstroPro student email campaign — " + marketName,
        );
        url.searchParams.set("item_number", ref);
        url.searchParams.set("amount", price.toFixed(2));
        url.searchParams.set("currency_code", "USD");
        url.searchParams.set("no_shipping", "1");
        payLink.href = url.href;
        payLink.removeAttribute("aria-disabled");
        payLink.classList.remove("is-disabled");
      } else {
        payLink.href = "mailto:support@astroprostudentresourcecenter.com";
        payLink.setAttribute("aria-disabled", "true");
        payLink.classList.add("is-disabled");
      }
    }
  };
  select?.addEventListener("change", update);
  update();
  for (const link of [payLink, continueLink])
    link?.addEventListener("click", (event) => {
      if (link.getAttribute("aria-disabled") === "true") {
        event.preventDefault();
        select?.focus();
        toast("Choose your market first.");
      }
    });
}
function setupPartnerOnboarding() {
  const form = $('[data-intake="partner-campaign"]');
  if (!form) return;
  const query = new URLSearchParams(location.search),
    market = query.get("market") || "",
    marketName = query.get("marketName") || "",
    orderRef = query.get("orderRef") || "";
  for (const [name, value] of [
    ["market", market],
    ["marketName", marketName],
    ["orderRef", orderRef],
  ]) {
    const input = form.elements.namedItem(name);
    if (input) input.value = value;
  }
  const summary = $("[data-order-summary]");
  if (summary) {
    summary.textContent =
      market && orderRef
        ? "Market: " + marketName + " · Reference: " + orderRef
        : "We couldn't find your order details. Start from the Property Partners page so your order is linked correctly.";
    summary.hidden = false;
  }
  const flyerInput = form.elements.namedItem("flyer"),
    designCheckbox = form.elements.namedItem("wantsFlyerDesigned");
  const syncFlyerChoice = () => {
    const hasFlyer = flyerInput && flyerInput.files && flyerInput.files.length;
    const wantsDesigned = designCheckbox && designCheckbox.checked;
    if (hasFlyer && designCheckbox) designCheckbox.checked = false;
    if (flyerInput)
      flyerInput.setCustomValidity(
        !hasFlyer && !wantsDesigned
          ? "Upload a flyer, or check the box to have AstroPro design one."
          : "",
      );
  };
  flyerInput?.addEventListener("change", syncFlyerChoice);
  designCheckbox?.addEventListener("change", () => {
    if (designCheckbox.checked && flyerInput) flyerInput.value = "";
    syncFlyerChoice();
  });
  syncFlyerChoice();
}
function setupSchool() {
  const form = $("#schoolSearch");
  if (!form) return;
  const search = $("#schoolName"),
    topic = $("#schoolTopic"),
    params = new URLSearchParams(location.search);
  search.value = (params.get("school") || "").slice(0, 150);
  if ([...topic.options].some((o) => o.value === params.get("topic")))
    topic.value = params.get("topic");
  search.addEventListener("input", () => search.setCustomValidity(""));
  form.addEventListener("submit", (event) => {
    search.value = search.value.trim().replace(/\s+/g, " ");
    if (!search.value) {
      event.preventDefault();
      search.setCustomValidity("Enter your college or university name.");
      search.reportValidity();
      return;
    }
    // The browser submits the native GET form directly, including without JavaScript.
    // Keep the campus selection when someone returns from their search results.
    const next = new URLSearchParams({
      school: search.value,
      topic: topic.value,
    });
    history.replaceState(null, "", location.pathname + "?" + next);
  });
}
function setupAdmin() {
  const login = $("#adminLogin");
  if (!login) return;
  const session = createPrivateSession(document.baseURI);
  let cursor = null,
    busy = false,
    idleTimer,
    operation = 0;
  const message = $("#adminMessage"),
    records = $("#adminRecords"),
    view = $("#adminView"),
    status = $("#adminStatus"),
    type = $("#adminType");
  const names = {
    listing: "Resource submission",
    mentee: "Student mentoring interest",
    mentor: "Volunteer mentor interest",
    "data-request": "Personal data request",
    unsubscribe: "Email preference request",
  };
  function touch() {
    clearTimeout(idleTimer);
    if (session.unlocked)
      idleTimer = setTimeout(
        () =>
          lock(
            "Inbox locked after 15 minutes without activity. Enter the private key to reopen it.",
          ),
        15 * 60 * 1000,
      );
  }
  function controls() {
    $("#adminRefresh").disabled = busy;
    $("#adminMore").disabled = busy;
    view.disabled = busy;
    status.disabled = busy || view.value === "preferences";
    type.disabled = busy || view.value === "preferences";
    $("button", login).disabled = busy;
    records.setAttribute("aria-busy", String(busy));
    for (const button of $$("[data-review-status]", records))
      button.disabled =
        busy ||
        button.dataset.reviewStatus ===
          button.closest("article").dataset.status;
  }
  function failure(err) {
    if (err.name === "AbortError") return;
    if (err.status === 401) lock(err.message);
    else
      message.textContent =
        err.message || "Could not load inbox. Please try again.";
  }
  function drawPreferences(items) {
    for (const item of items) {
      const article = document.createElement("article");
      article.className = "admin-record";
      const h = document.createElement("h2");
      h.textContent = item.email;
      const p = document.createElement("p");
      p.textContent = item.do_not_contact
        ? "Do not contact for Student Resource Center marketing."
        : "No do-not-contact preference recorded.";
      const meta = document.createElement("p");
      meta.className = "fineprint";
      meta.textContent = "Preference updated: " + item.updated_at;
      article.append(h, p, meta);
      records.append(article);
    }
  }
  function draw(items) {
    for (const item of items) {
      const article = document.createElement("article");
      article.className = "admin-record";
      article.dataset.status = item.status;
      const h = document.createElement("h2");
      h.textContent = (names[item.type] || item.type) + " · " + item.status;
      const meta = document.createElement("p");
      meta.className = "fineprint";
      meta.textContent = item.id + " · " + item.created_at;
      const pre = document.createElement("pre");
      pre.textContent = JSON.stringify(item.payload, null, 2);
      const actions = document.createElement("div");
      actions.className = "admin-controls";
      for (const state of ["new", "reviewed", "resolved"]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn btn-ghost";
        b.textContent = "Mark " + state;
        b.dataset.reviewStatus = state;
        b.disabled = item.status === state;
        b.addEventListener("click", async () => {
          if (busy) return;
          const current = ++operation;
          busy = true;
          controls();
          try {
            await session.request("submissions/" + item.id, {
              method: "PATCH",
              body: JSON.stringify({ status: state }),
            });
            item.status = state;
            article.dataset.status = state;
            h.textContent = (names[item.type] || item.type) + " · " + state;
            message.textContent =
              "Request status updated. Refresh to reapply filters.";
          } catch (err) {
            failure(err);
          } finally {
            if (current === operation) {
              busy = false;
              controls();
            }
          }
        });
        actions.append(b);
      }
      article.append(h, meta, pre, actions);
      records.append(article);
    }
  }
  async function refresh(more = false) {
    if (busy || !session.unlocked || (more && !cursor)) return;
    const current = ++operation;
    busy = true;
    if (!more) {
      cursor = null;
      records.replaceChildren();
      $("#adminMore").hidden = true;
    }
    controls();
    try {
      message.textContent = "Loading…";
      const params = new URLSearchParams();
      if (view.value === "submissions") {
        if (status.value) params.set("status", status.value);
        if (type.value) params.set("type", type.value);
      }
      if (more && cursor) params.set("cursor", cursor);
      const data = await session.request(view.value + "?" + params);
      if (!Array.isArray(data.items))
        throw Error(
          "The inbox returned an unreadable response. Please refresh.",
        );
      if (!more) records.replaceChildren();
      if (view.value === "preferences") drawPreferences(data.items);
      else draw(data.items);
      cursor = data.nextCursor;
      $("#adminMore").hidden = !cursor;
      login.hidden = true;
      $("#adminInbox").hidden = false;
      message.textContent = data.items.length
        ? `${records.children.length} private ${view.value === "preferences" ? "preferences" : "requests"} loaded${cursor ? "; older records are available" : ""}.`
        : "No records match this view.";
      touch();
    } catch (err) {
      failure(err);
    } finally {
      if (current === operation) {
        busy = false;
        controls();
      }
    }
  }
  function lock(reason = "Inbox locked.") {
    session.lock();
    operation++;
    clearTimeout(idleTimer);
    $("#adminToken").value = "";
    records.replaceChildren();
    $("#adminInbox").hidden = true;
    login.hidden = false;
    cursor = null;
    busy = false;
    controls();
    message.textContent = reason;
  }
  login.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy || !login.reportValidity()) return;
    session.unlock($("#adminToken").value.trim());
    $("#adminToken").value = "";
    touch();
    refresh();
  });
  $("#adminRefresh").addEventListener("click", () => refresh());
  $("#adminMore").addEventListener("click", () => refresh(true));
  for (const input of [view, status, type])
    input.addEventListener("change", () => refresh());
  $("#adminLogout").addEventListener("click", () => {
    lock();
    $("#adminToken").focus();
  });
  for (const event of ["pointerdown", "keydown", "focusin"])
    document.addEventListener(event, touch, { passive: true });
  window.addEventListener("pagehide", () => lock());
}
setupDirectory();
setupResourceSearch();
setupMarkets();
setupForms();
setupPartnerPay();
setupPartnerOnboarding();
setupSchool();
setupAdmin();
updateSaveButtons();
renderSaved();
if (location.hash === "#organizations") {
  const suggestion = $("#organizations");
  if (suggestion?.tagName === "DETAILS") suggestion.open = true;
}
window.addEventListener("hashchange", () => {
  const suggestion = $("#organizations");
  if (location.hash === "#organizations" && suggestion?.tagName === "DETAILS")
    suggestion.open = true;
});

if (document.body.dataset.page === "financial-aid") import("./aid-room.js").catch(() => {});

// Top menu: "Log in" until this browser has a saved War Room sign-in, then "My War Room".
(() => {
  try {
    const last = localStorage.getItem("astropro.sublease.last");
    const tok = last && localStorage.getItem("astropro.sublease." + last);
    document.querySelectorAll("[data-war-login]").forEach((a) => {
      if (last && tok) { a.textContent = "My War Room"; a.href = "sublease-manage.html#" + last + "." + tok; }
    });
  } catch {}
})();
