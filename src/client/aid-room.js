const KEY = "aid-room-v1";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let state = { who: "", first: "", checked: {}, rows: null, cmp: [{}, {}, {}], ws: {}, big: false };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (saved && typeof saved === "object") state = { ...state, ...saved };
} catch {}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
};
const money = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);

/* ---- Picker ---- */
const picker = $("[data-aid-picker]");
const result = $("[data-aid-result]");
const WHO = {
  dependent:
    "You and the parent who also signs each need your own FSA ID, and both of you sign. Send your parent an invite once you start the form.",
  independent:
    "You file on your own. If you're married, your spouse may need to contribute too.",
  unsure:
    "Start the form. It asks a few questions about your situation and decides whether you're dependent or independent. Gather the parent items in the checklist now, just in case.",
};
const FIRST = {
  first:
    "Since this is your first time, create your FSA ID today. Give it a few days to be verified before you need to sign.",
  returning:
    "Since you're filing again, sign in with the FSA ID you already have. Some information from last year may carry over, but check every answer.",
};
function renderResult() {
  if (!result) return;
  if (!state.who && !state.first) return;
  result.replaceChildren();
  const h = document.createElement("h3");
  h.textContent = "Your plan";
  result.append(h);
  for (const text of [WHO[state.who], FIRST[state.first]].filter(Boolean)) {
    const p = document.createElement("p");
    p.textContent = text;
    result.append(p);
  }
  const row = document.createElement("div");
  row.className = "aid-actions";
  const a1 = document.createElement("a");
  a1.className = "btn btn-primary";
  a1.href =
    state.first === "returning"
      ? "https://studentaid.gov/h/apply-for-aid/fafsa"
      : "https://studentaid.gov/fsa-id/create-account/launch";
  a1.target = "_blank";
  a1.rel = "noopener noreferrer";
  a1.textContent = state.first === "returning" ? "Start your FAFSA" : "Create your FSA ID";
  const a2 = document.createElement("a");
  a2.className = "btn btn-ghost";
  a2.href = "#documents";
  a2.textContent = "Go to my checklist";
  row.append(a1, a2);
  result.append(row);
}
function applyWho() {
  const parent = $('[data-group="parent"]');
  if (parent) parent.hidden = state.who === "independent";
  $$("[data-for-parent]").forEach((el) => (el.hidden = state.who === "independent"));
  updateProgress();
}
$$('input[name="aid-who"]').forEach((i) => {
  i.checked = i.value === state.who;
  i.addEventListener("change", () => {
    state.who = i.value;
    save();
    renderResult();
    applyWho();
  });
});
$$('input[name="aid-first"]').forEach((i) => {
  i.checked = i.value === state.first;
  i.addEventListener("change", () => {
    state.first = i.value;
    save();
    renderResult();
  });
});

/* ---- Checklist ---- */
const boxes = $$("[data-item]");
function updateProgress() {
  const visible = boxes.filter((b) => !b.closest("[hidden]"));
  const done = visible.filter((b) => b.checked).length;
  const total = visible.length;
  const count = $("[data-aid-count]");
  const bar = $("[data-aid-bar]");
  const hint = $("[data-aid-hint]");
  if (!count) return;
  count.textContent = `${done} of ${total} ready`;
  if (bar) bar.style.width = total ? `${Math.round((done / total) * 100)}%` : "0%";
  if (hint)
    hint.textContent =
      done === 0
        ? "Start with the first item."
        : done === total
          ? "You're ready to file. Head to studentaid.gov."
          : "Keep going. You're making progress.";
}
boxes.forEach((b) => {
  b.checked = !!state.checked[b.dataset.item];
  b.addEventListener("change", () => {
    state.checked[b.dataset.item] = b.checked;
    save();
    updateProgress();
  });
});
$("[data-aid-reset]")?.addEventListener("click", () => {
  state.checked = {};
  boxes.forEach((b) => (b.checked = false));
  save();
  updateProgress();
});
const printOnly = (cls) => {
  document.body.classList.add(cls);
  window.print();
};
$("[data-aid-print]")?.addEventListener("click", () => printOnly("aid-printing"));
$("[data-aid-ws-print]")?.addEventListener("click", () => printOnly("aid-printing-ws"));
window.addEventListener("afterprint", () =>
  document.body.classList.remove("aid-printing", "aid-printing-ws"),
);

/* ---- Bigger text ---- */
const bigBtn = $("[data-aid-big]");
function applyBig() {
  document.documentElement.classList.toggle("aid-big", !!state.big);
  if (bigBtn) {
    bigBtn.setAttribute("aria-pressed", String(!!state.big));
    bigBtn.textContent = state.big ? "Normal text" : "Bigger text";
  }
}
bigBtn?.addEventListener("click", () => {
  state.big = !state.big;
  save();
  applyBig();
});
applyBig();

/* ---- Worksheet ---- */
const wsFields = $$("[data-ws]");
const wsNote = $("[data-aid-ws-note]");
wsFields.forEach((f) => {
  if (state.ws[f.dataset.ws] != null) f.value = state.ws[f.dataset.ws];
  f.addEventListener("input", () => {
    state.ws[f.dataset.ws] = f.value;
    save();
  });
});
$("[data-aid-ws-clear]")?.addEventListener("click", () => {
  state.ws = {};
  wsFields.forEach((f) => (f.value = ""));
  save();
  if (wsNote) wsNote.textContent = "Worksheet cleared.";
});
$("[data-aid-ws-copy]")?.addEventListener("click", async () => {
  const lines = ["My FAFSA worksheet", ""];
  wsFields.forEach((f) => {
    if (f.closest("[hidden]") || !f.value.trim()) return;
    const label = $(`label[for="${f.id}"]`)?.textContent || f.dataset.ws;
    lines.push(`${label}: ${f.value.trim().replace(/\n/g, ", ")}`);
  });
  const text = lines.join("\n");
  try {
    await navigator.clipboard.writeText(text);
    if (wsNote) wsNote.textContent = "Copied. Paste it into a note or message to yourself.";
  } catch {
    if (wsNote) wsNote.textContent = "Couldn't copy. Use Print instead.";
  }
});

/* ---- Deadline tracker ---- */
const rowsEl = $("[data-aid-rows]");
if (!Array.isArray(state.rows) || !state.rows.length)
  state.rows = [
    { name: "My first-choice school", date: "" },
    { name: "My state", date: "" },
  ];
const today = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const parse = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
function daysText(date) {
  const d = parse(date);
  if (!d) return { text: "Add a date", cls: "" };
  const n = Math.round((d - today()) / 86400000);
  if (n < 0) return { text: "Passed", cls: "past" };
  if (n === 0) return { text: "Due today", cls: "soon" };
  if (n === 1) return { text: "1 day left", cls: "soon" };
  return { text: `${n} days left`, cls: n <= 14 ? "soon" : "ok" };
}
function renderRows() {
  if (!rowsEl) return;
  rowsEl.replaceChildren();
  state.rows.forEach((r, i) => {
    const row = document.createElement("div");
    row.className = "aid-row";
    const nameWrap = document.createElement("div");
    const nl = document.createElement("label");
    nl.htmlFor = `aid-name-${i}`;
    nl.textContent = "Deadline for";
    const ni = document.createElement("input");
    ni.id = `aid-name-${i}`;
    ni.type = "text";
    ni.value = r.name;
    ni.autocomplete = "off";
    ni.addEventListener("input", () => {
      state.rows[i].name = ni.value;
      save();
    });
    nameWrap.append(nl, ni);
    const dateWrap = document.createElement("div");
    const dl = document.createElement("label");
    dl.htmlFor = `aid-date-${i}`;
    dl.textContent = "Date";
    const di = document.createElement("input");
    di.id = `aid-date-${i}`;
    di.type = "date";
    di.value = r.date;
    const pill = document.createElement("span");
    const upd = () => {
      const t = daysText(state.rows[i].date);
      pill.textContent = t.text;
      pill.className = `aid-pill ${t.cls}`;
    };
    di.addEventListener("input", () => {
      state.rows[i].date = di.value;
      save();
      upd();
    });
    dateWrap.append(dl, di);
    const end = document.createElement("div");
    end.className = "aid-row-end";
    upd();
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "aid-remove";
    rm.setAttribute("aria-label", `Remove ${r.name || "this deadline"}`);
    rm.textContent = "Remove";
    rm.addEventListener("click", () => {
      state.rows.splice(i, 1);
      save();
      renderRows();
    });
    end.append(pill, rm);
    row.append(nameWrap, dateWrap, end);
    rowsEl.append(row);
  });
}
$("[data-aid-add]")?.addEventListener("click", () => {
  if (state.rows.length >= 12) return;
  state.rows.push({ name: "", date: "" });
  save();
  renderRows();
  $$("input[id^='aid-name-']").pop()?.focus();
});
$("[data-aid-ics]")?.addEventListener("click", () => {
  const items = state.rows.filter((r) => parse(r.date));
  if (!items.length) {
    const n = $(".aid-fine", $("[data-aid-tracker]"));
    if (n) n.textContent = "Add at least one date first.";
    return;
  }
  const esc = (t) => String(t).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const ymd = (d) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AstroPro Student Resource Center//Financial Aid//EN",
  ];
  items.forEach((r, i) => {
    const d = parse(r.date);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const title = `Financial aid deadline: ${r.name || "FAFSA"}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:aid-${ymd(d)}-${i}@astroprostudentresourcecenter.com`,
      `DTSTAMP:${ymd(today())}T000000Z`,
      `DTSTART;VALUE=DATE:${ymd(d)}`,
      `DTEND;VALUE=DATE:${ymd(next)}`,
      `SUMMARY:${esc(title)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(title)}`,
      "TRIGGER:-P7D",
      "END:VALARM",
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "financial-aid-deadlines.ics";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

/* ---- Compare offers ---- */
const cols = $$("[data-col]");
const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
function line(label, value, strong) {
  const d = document.createElement("div");
  d.className = "aid-out-line" + (strong ? " strong" : "");
  const l = document.createElement("span");
  l.textContent = label;
  const v = document.createElement("b");
  v.textContent = value;
  d.append(l, v);
  return d;
}
function compute() {
  const res = cols.map((col, i) => {
    const f = (k) => $(`[data-f="${k}"]`, col);
    const vals = state.cmp[i] || {};
    const coa = num(f("coa").value);
    const grants = num(f("grants").value);
    const ws = num(f("ws").value);
    const loans = num(f("loans").value);
    const name = f("name").value.trim() || f("name").placeholder;
    const out = $("[data-out]", col);
    out.replaceChildren();
    if (!coa) return { name, coa: 0 };
    const net = Math.max(0, coa - grants);
    const left = Math.max(0, net - ws - loans);
    out.append(
      line("Net price", money(net), true),
      line("Loans per year", money(loans)),
      line("Loans over 4 years", money(loans * 4)),
      line("Still to cover", money(left)),
    );
    return { name, coa, net, loans, left };
  });
  const have = res.filter((r) => r.coa);
  const note = $("[data-aid-cmp-note]");
  if (!note) return;
  if (have.length < 2) {
    note.textContent = "";
    return;
  }
  const low = have.reduce((a, b) => (b.net < a.net ? b : a));
  const lowLoan = have.reduce((a, b) => (b.loans < a.loans ? b : a));
  note.textContent =
    low === lowLoan
      ? `${low.name} has the lowest net price and the fewest loans. Loan totals don't include interest.`
      : `${low.name} has the lowest net price. ${lowLoan.name} has the fewest loans. Loan totals don't include interest.`;
}
cols.forEach((col, i) => {
  const saved = state.cmp[i] || {};
  $$("[data-f]", col).forEach((inp) => {
    if (saved[inp.dataset.f] != null) inp.value = saved[inp.dataset.f];
    inp.addEventListener("input", () => {
      state.cmp[i] = { ...(state.cmp[i] || {}), [inp.dataset.f]: inp.value };
      save();
      compute();
    });
  });
});

renderResult();
applyWho();
renderRows();
compute();
