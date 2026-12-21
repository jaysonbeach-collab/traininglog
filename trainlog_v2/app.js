/* TrainLog v2: RP-based home-gym training app (phone-first PWA).
   Logic lives in js/engine.js (pure, unit-tested); data in js/data.js; storage in js/store.js. */
import { DISCLAIMER, EXERCISES, EXERCISE_BY_ID, MUSCLES, PATTERNS, CARDIO } from "./js/data.js";
import * as E from "./js/engine.js";
import { loadState, saveState, defaultState, migrate, todayISO, uid } from "./js/store.js";

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let state = loadState();
const persist = () => { if (!saveState(state)) flash("#save-hint", "Storage is full. Export a backup."); };
persist();

// UI-only state for the pre-workout screen
const ui = { checkin: {}, modifier: "proceed", dayIndex: null, restTimer: null, restEnd: 0, tab: "today" };

// ---------- helpers ----------
const U = () => state.units;
const fmtLoad = (ex, load) => {
  if (ex.loadType === "bodyweight") return "BW";
  if (load === "" || load == null) return "—";
  return ex.loadType === "dumbbell" ? `${load} ${U()} each` : `${load} ${U()}`;
};
const exDef = (id) => EXERCISE_BY_ID[id] || { id, name: String(id).replace(/^legacy:/, ""), primary: [], secondary: [], loadType: "free", rest: 90, compound: true, pattern: "", requires: [] };
const restFor = (ex) => ex.rest || 90;
const fmtRest = (sec) => (sec >= 120 ? `${Math.round(sec / 60 * 2) / 2} min` : `${sec}s`);
function flash(sel, msg) { const el = $(sel); if (!el) return; el.textContent = msg; clearTimeout(el._t); el._t = setTimeout(() => (el.textContent = ""), 3500); }
function mondayOf(iso) { const d = new Date(iso + "T00:00:00"); const day = d.getDay(); d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day)); return todayISO(d); }
function addDays(iso, n) { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return todayISO(d); }

function position() { return E.mesoPosition(state.sessions, state.meso, state.program); }

function historyFor(exerciseId) {
  const out = [];
  for (const s of state.sessions) {
    for (const ex of s.exercises || []) {
      if (ex.exerciseId === exerciseId) out.push({ meso: s.meso, week: s.week, deload: !!(s.deload || ex.deload), targetRIR: ex.targetRIR, setsPlanned: ex.setsPlanned, joint: ex.joint, sets: ex.sets, date: s.date });
    }
  }
  return out;
}

function deloadSessionsDone(meso) { return state.sessions.filter((s) => s.meso === meso && s.week === E.BLOCK_WEEKS).length; }

// ---------- tabs ----------
$$(".tab").forEach((btn) => btn.addEventListener("click", () => showView(btn.dataset.tab)));
function showView(tab) {
  ui.tab = tab;
  $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  for (const t of ["today", "program", "progress", "settings"]) $(`#view-${t}`).style.display = t === tab ? "" : "none";
  if (tab === "today") renderToday();
  if (tab === "program") renderProgram();
  if (tab === "progress") renderProgress();
  if (tab === "settings") renderSettings();
  window.scrollTo(0, 0);
}

// ---------- TODAY ----------
const CHECKIN_FIELDS = [
  { key: "sleep", label: "Sleep", lo: "Poor", hi: "Great" },
  { key: "energy", label: "Energy", lo: "Drained", hi: "Fresh" },
  { key: "soreness", label: "Soreness", lo: "Very sore", hi: "None" },
  { key: "joints", label: "Joints", lo: "Sharp pain", hi: "Fine" },
  { key: "motivation", label: "Motivation", lo: "Low", hi: "High" }
];

function renderToday() {
  $("#disclaimer-text").textContent = DISCLAIMER;
  $("#disclaimer-card").style.display = state.seenDisclaimer ? "none" : "";
  $("#subtitle").textContent = state.program.name;

  if (state.activeWorkout) { renderWorkout(); return; }
  $("#workout-player").style.display = "none";
  $("#session-view").style.display = "none";
  $("#today-intro").style.display = "";

  const pos = position();
  const dayIdx = ui.dayIndex ?? E.nextDayIndex(state.program, pos.doneDayIds);
  const day = state.program.days[dayIdx];
  const deload = pos.week >= E.BLOCK_WEEKS;
  $("#today-title").textContent = day.name;
  $("#today-meta").textContent = day.focus + (pos.doneDayIds.length ? ` · ${pos.doneDayIds.length}/${state.program.days.length} done this week` : "");
  $("#meso-pill").textContent = `Meso ${pos.meso} · Week ${pos.week} of ${E.BLOCK_WEEKS}`;
  $("#rir-pill").textContent = deload ? "Deload week" : `Target ${E.rirLabel(pos.week)}`;
  const left = pos.sessionsLeftInBlock - (deload ? 0 : state.program.days.length);
  $("#deload-pill").textContent = deload ? "Recover: easy sessions" : `Deload in ${Math.max(0, left)} sessions`;
  if (pos.newMeso) $("#meso-pill").textContent = `New mesocycle ${pos.meso} · Week 1`;

  const picker = $("#day-picker");
  picker.innerHTML = state.program.days.map((d, i) => `<option value="${i}" ${i === dayIdx ? "selected" : ""}>${esc(d.name)}${pos.doneDayIds.includes(d.id) ? " ✓" : ""}</option>`).join("");
  const cardio = deload ? CARDIO.deload : CARDIO[day.type] || CARDIO.upper;
  $("#today-cardio").textContent = `${cardio.label}: ${cardio.plan}`;

  renderCheckin();
  renderDaily();
  renderLastSummary();
}

$("#day-picker").addEventListener("change", (e) => { ui.dayIndex = Number(e.target.value); renderToday(); });
$("#disclaimer-ok").addEventListener("click", () => { state.seenDisclaimer = true; persist(); renderToday(); });

function renderCheckin() {
  const rows = $("#checkin-rows");
  rows.innerHTML = CHECKIN_FIELDS.map((f) => `
    <div class="checkin-row">
      <div class="ck-label">${f.label}<span class="muted small"> ${f.lo} → ${f.hi}</span></div>
      <div class="seg scale" data-ck="${f.key}">
        ${[1, 2, 3, 4, 5].map((v) => `<button data-v="${v}" class="${ui.checkin[f.key] === v ? "on" : ""}">${v}</button>`).join("")}
      </div>
    </div>`).join("");
  updateAdvice();
}

$("#checkin-rows").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]"); if (!b) return;
  const key = b.parentElement.dataset.ck; const v = Number(b.dataset.v);
  ui.checkin[key] = ui.checkin[key] === v ? undefined : v;
  renderCheckin();
});

function updateAdvice() {
  const box = $("#checkin-advice");
  const filled = CHECKIN_FIELDS.filter((f) => ui.checkin[f.key]).length;
  if (!filled) { box.style.display = "none"; setModifier(ui.modifierManual ? ui.modifier : "proceed", false); return; }
  const trend = E.performanceTrend(state.sessions);
  const adv = E.recoveryAdvice(fillDefaults(ui.checkin), trend);
  ui.advice = adv;
  const a = E.ACTIONS[adv.action];
  box.style.display = "";
  box.className = "advice" + (adv.action === "proceed" ? " ok" : adv.action === "hold" ? "" : " warn");
  box.innerHTML = `<strong>${a.label}.</strong> ${esc(a.text)}${adv.reasons.length ? `<div class="small muted">Why: ${esc(adv.reasons.join(", "))}.</div>` : ""}${adv.painWarning ? `<div class="small"><strong>Pain:</strong> ${esc(adv.painWarning)}</div>` : ""}${adv.action === "deload" && position().week < E.BLOCK_WEEKS ? `<button class="ghost" id="advice-force-deload" style="margin-top:8px">Start deload week now</button>` : ""}`;
  if (!ui.modifierManual) setModifier(adv.action, false);
}

function fillDefaults(c) { const o = {}; for (const f of CHECKIN_FIELDS) o[f.key] = c[f.key] ?? 4; return o; }

$("#checkin-advice").addEventListener("click", (e) => {
  if (e.target.id === "advice-force-deload") { forceDeload(); }
});

function setModifier(mod, manual = true) {
  ui.modifier = mod;
  if (manual) ui.modifierManual = true;
  $$("#modifier-seg button").forEach((b) => b.classList.toggle("on", b.dataset.mod === mod));
}
$("#modifier-seg").addEventListener("click", (e) => { const b = e.target.closest("button[data-mod]"); if (b) setModifier(b.dataset.mod); });

function renderDaily() {
  const today = todayISO();
  const last = [...state.bodyMetrics].sort((a, b) => b.date.localeCompare(a.date))[0];
  $("#bw-quick").placeholder = last ? `Morning weight (last ${last.weight})` : "Morning weight";
  const todayEntry = state.bodyMetrics.find((b) => b.date === today);
  $("#bw-quick-status").textContent = todayEntry ? `Logged today: ${todayEntry.weight} ${U()}` : "";
  const n = state.nutritionLog[today] || {};
  $("#nut-cal").classList.toggle("on", !!n.calories);
  $("#nut-pro").classList.toggle("on", !!n.protein);
  const p = state.profile;
  $("#nut-targets").textContent = `Targets: ${p.calorieTarget ? p.calorieTarget + " kcal · " : "set calories in Settings · "}${p.proteinTarget ? p.proteinTarget + " g protein" : ""}${p.stepsTarget ? ` · ${p.stepsTarget.toLocaleString()} steps` : ""}`;
}

function logWeight(val, waist) {
  const w = parseFloat(val);
  if (!Number.isFinite(w) || w < 50 || w > 700) return false;
  const date = todayISO();
  state.bodyMetrics = state.bodyMetrics.filter((b) => b.date !== date);
  const entry = { date, weight: w };
  const wa = parseFloat(waist); if (Number.isFinite(wa)) entry.waist = wa;
  state.bodyMetrics.push(entry);
  state.bodyMetrics.sort((a, b) => a.date.localeCompare(b.date));
  persist();
  return true;
}

$("#bw-quick-add").addEventListener("click", () => {
  if (!logWeight($("#bw-quick").value)) { flash("#bw-quick-status", "Enter a valid weight."); return; }
  $("#bw-quick").value = ""; renderDaily();
});
for (const [id, key] of [["#nut-cal", "calories"], ["#nut-pro", "protein"]]) {
  $(id).addEventListener("click", () => {
    const d = todayISO(); state.nutritionLog[d] = state.nutritionLog[d] || {};
    state.nutritionLog[d][key] = !state.nutritionLog[d][key]; persist(); renderDaily();
  });
}

function renderLastSummary() {
  const box = $("#last-summary");
  const s = state.sessions[0];
  if (!s || !s.nextNotes?.length || s.date !== todayISO()) { box.style.display = "none"; return; }
  box.style.display = "";
  box.innerHTML = `<div class="h2">Saved: ${esc(s.dayName)} — next time</div><ul class="muted small tight">${s.nextNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;
}

// ---------- Workout ----------
$("#start-workout").addEventListener("click", startWorkout);

function startWorkout() {
  let pos = position();
  if (pos.newMeso) {
    state.meso = { number: pos.meso, startedAt: todayISO(), forceDeload: false };
    pos = position();
  }
  const dayIndex = ui.dayIndex ?? E.nextDayIndex(state.program, pos.doneDayIds);
  const day = state.program.days[dayIndex];
  const modifier = pos.week >= E.BLOCK_WEEKS ? "deload" : ui.modifier;
  const filled = CHECKIN_FIELDS.some((f) => ui.checkin[f.key]);
  state.activeWorkout = {
    id: uid(), date: todayISO(), startedAt: Date.now(), dayId: day.id, dayIndex, dayName: day.name, dayType: day.type,
    meso: pos.meso, week: pos.week, modifier, deload: modifier === "deload",
    checkin: filled ? { ...ui.checkin, action: ui.advice?.action } : null,
    exercises: day.slots.map((slot) => buildExercise(slot, pos, modifier)),
    cardio: { minutes: "", done: false },
    notes: ""
  };
  if (filled) state.checkins[todayISO()] = { ...ui.checkin, action: ui.advice?.action, chosen: modifier };
  persist();
  renderWorkout();
  window.scrollTo(0, 0);
}

function buildExercise(slot, pos, modifier) {
  const ex = exDef(slot.exerciseId);
  const options = E.loadOptions(ex, state.equipment);
  const rec = E.recommend({ exercise: ex, slot, history: historyFor(ex.id), meso: pos.meso, week: pos.week, modifier, options, deloadIndex: deloadSessionsDone(pos.meso) });
  return {
    slotId: slot.id, exerciseId: ex.id, name: ex.name, repMin: slot.repMin, repMax: slot.repMax,
    targetRIR: rec.targetRIR, setsPlanned: rec.sets, deload: rec.deload, rec: { load: rec.load, reps: rec.reps, note: rec.note, kind: rec.kind, painFlag: rec.painFlag, swapTo: rec.swapTo || null },
    sets: Array.from({ length: rec.sets }, () => ({ load: rec.load ?? "", reps: rec.reps ?? "", rir: rec.targetRIR ?? "", done: false })),
    joint: "none", pump: "", notes: ""
  };
}

function renderWorkout() {
  const w = state.activeWorkout;
  $("#today-intro").style.display = "none";
  $("#session-view").style.display = "none";
  $("#workout-player").style.display = "";
  $("#workout-name").textContent = w.dayName;
  const modText = { proceed: "", hold: " · holding volume", reduce: " · reduced volume", deload: " · deload session" }[w.modifier] || "";
  $("#workout-desc").textContent = `Meso ${w.meso} · Week ${w.week} · ${w.deload ? "Deload: easy effort" : "Target " + E.rirLabel(w.week)}${modText}`;
  $("#exercise-list").innerHTML = w.exercises.map((x, i) => exerciseHTML(x, i)).join("");
  renderCardioBlock();
  $("#session-notes").value = w.notes || "";
  updatePainBanner();
  updateProgressCount();
}

function exerciseHTML(x, i) {
  const ex = exDef(x.exerciseId);
  const options = E.loadOptions(ex, state.equipment);
  const last = historyFor(x.exerciseId).find((h) => h.sets?.some((s) => s.done));
  const lastText = last ? last.sets.filter((s) => s.done).map((s) => `${s.load === "" || ex.loadType === "bodyweight" ? "" : s.load + "×"}${s.reps}${s.rir !== "" && s.rir != null ? "@" + s.rir : ""}`).join(", ") : "";
  const target = x.deload
    ? `Deload · ${x.setsPlanned} sets × ~${x.rec.reps} reps · easy`
    : `${x.setsPlanned} sets · ${x.repMin}–${x.repMax} reps · ${x.targetRIR} RIR · rest ${fmtRest(restFor(ex))}`;
  const rowHTML = (s, j) => `
    <div class="set ${s.done ? "is-done" : ""}" data-ex="${i}" data-set="${j}">
      <div class="badge">${j + 1}</div>
      ${loadControl(ex, options, s.load, i, j)}
      <input class="input" inputmode="numeric" pattern="[0-9]*" aria-label="Reps" placeholder="reps" data-field="reps" value="${esc(s.reps)}" />
      <select class="input rir" aria-label="RIR" data-field="rir">
        <option value="">RIR</option>${[0, 1, 2, 3, 4, 5].map((r) => `<option value="${r}" ${String(s.rir) === String(r) ? "selected" : ""}>${r} RIR</option>`).join("")}
      </select>
      <button class="check ${s.done ? "done" : ""}" data-action="toggle" aria-label="Set done">${s.done ? "✓" : "○"}</button>
    </div>`;
  return `
  <div class="exercise ${x.rec.painFlag ? "flag" : ""}" data-ex="${i}">
    <div class="ex-head">
      <div>
        <div class="ex-name">${esc(x.name)}</div>
        <div class="ex-meta">${esc(target)}</div>
      </div>
      <div class="ex-actions">
        ${ex.video ? `<a class="ghost small-btn" href="${esc(ex.video)}" target="_blank" rel="noopener">Video</a>` : ""}
        ${EXERCISE_BY_ID[x.exerciseId] ? `<button class="ghost small-btn" data-action="swap">Swap</button>` : ""}
      </div>
    </div>
    <div class="rec ${x.rec.kind}">
      <strong>Today:</strong> ${x.rec.load != null && x.rec.load !== "" ? esc(fmtLoad(ex, x.rec.load)) + " × " : ""}${esc(x.rec.reps ?? "")} reps${ex.perSide ? " per side" : ""}
      ${x.rec.note ? `<div class="small">${esc(x.rec.note)}</div>` : ""}
      ${lastText ? `<div class="small muted">Last time: ${esc(lastText)}</div>` : ""}
    </div>
    <div class="sets">${x.sets.map(rowHTML).join("")}</div>
    <div class="row ex-foot">
      <button class="ghost small-btn" data-action="add-set">+ Set</button>
      <span class="label inline">Joints</span>
      <div class="seg mini" data-joint="${i}">
        ${["none", "mild", "sharp"].map((j) => `<button data-j="${j}" class="${x.joint === j ? "on" : ""} ${j === "sharp" ? "danger-on" : ""}">${j}</button>`).join("")}
      </div>
      <span class="label inline">Pump</span>
      <div class="seg mini" data-pump="${i}">
        ${["low", "ok", "great"].map((p) => `<button data-p="${p}" class="${x.pump === p ? "on" : ""}">${p}</button>`).join("")}
      </div>
    </div>
    ${x.joint === "sharp" ? `<div class="advice warn small">Stop this exercise. Sharp pain is a stop signal. Swap to a pain-free alternative next time and seek qualified guidance if it persists.</div>` : ""}
    <input class="input ex-notes" data-field="ex-notes" placeholder="Notes (setup, seat position, cues)" value="${esc(x.notes)}" />
  </div>`;
}

function loadControl(ex, options, value, i, j) {
  if (ex.loadType === "bodyweight") return `<div class="input bw">BW</div>`;
  if (options.length > 1 && options.length <= 60) {
    const opts = options.map((o) => `<option value="${o}" ${String(o) === String(value) ? "selected" : ""}>${o}${ex.loadType === "dumbbell" ? " ea" : ""}</option>`).join("");
    return `<select class="input load" aria-label="Load" data-field="load">${value === "" || value == null ? `<option value="" selected>load</option>` : ""}${opts}</select>`;
  }
  return `<input class="input load" inputmode="decimal" aria-label="Load" placeholder="load" data-field="load" value="${esc(value)}" />`;
}

const list = $("#exercise-list");
list.addEventListener("input", onSetField);
list.addEventListener("change", onSetField);
function onSetField(e) {
  const w = state.activeWorkout; if (!w) return;
  const el = e.target;
  const exEl = el.closest(".exercise"); if (!exEl) return;
  const x = w.exercises[Number(exEl.dataset.ex)];
  if (el.dataset.field === "ex-notes") { x.notes = el.value; persist(); return; }
  const row = el.closest(".set"); if (!row) return;
  const s = x.sets[Number(row.dataset.set)];
  const f = el.dataset.field;
  if (f === "load") s.load = el.value === "" ? "" : Number(el.value);
  if (f === "reps") s.reps = el.value === "" ? "" : Math.max(0, parseInt(el.value, 10) || 0);
  if (f === "rir") s.rir = el.value === "" ? "" : Number(el.value);
  persist();
}

list.addEventListener("click", (e) => {
  const w = state.activeWorkout; if (!w) return;
  const exEl = e.target.closest(".exercise"); if (!exEl) return;
  const i = Number(exEl.dataset.ex); const x = w.exercises[i];
  const btn = e.target.closest("button"); if (!btn) return;
  const action = btn.dataset.action;
  if (action === "toggle") {
    const row = btn.closest(".set"); const j = Number(row.dataset.set); const s = x.sets[j];
    // read the visible values (one tap completes the set with the prefilled targets)
    const ex = exDef(x.exerciseId);
    const loadEl = row.querySelector("[data-field=load]");
    if (loadEl) s.load = loadEl.value === "" ? "" : Number(loadEl.value);
    if (ex.loadType === "bodyweight") s.load = 0;
    const repsVal = row.querySelector("[data-field=reps]").value;
    s.reps = repsVal === "" ? "" : parseInt(repsVal, 10);
    const rirVal = row.querySelector("[data-field=rir]").value;
    s.rir = rirVal === "" ? "" : Number(rirVal);
    if (!s.done && (s.reps === "" || !(s.reps > 0))) { flash("#save-hint", "Enter reps first."); row.querySelector("[data-field=reps]").focus(); return; }
    if (!s.done && ex.loadType !== "bodyweight" && s.load === "") { flash("#save-hint", "Pick the load you used."); return; }
    s.done = !s.done;
    // carry this load forward to the next unfinished sets if they were blank
    if (s.done) x.sets.slice(j + 1).forEach((n) => { if (!n.done && (n.load === "" || n.load == null)) n.load = s.load; });
    persist();
    exEl.outerHTML = exerciseHTML(x, i);
    updateProgressCount();
    if (s.done && state.autoRest) startRest(restFor(ex), x.name);
  } else if (action === "add-set") {
    const lastSet = x.sets[x.sets.length - 1] || { load: x.rec.load ?? "", reps: x.rec.reps ?? "", rir: x.targetRIR ?? "" };
    x.sets.push({ load: lastSet.load, reps: lastSet.reps, rir: lastSet.rir, done: false });
    persist(); exEl.outerHTML = exerciseHTML(x, i); updateProgressCount();
  } else if (action === "swap") {
    openSwap(x.slotId, i);
  } else if (btn.dataset.j) {
    x.joint = btn.dataset.j; persist(); exEl.outerHTML = exerciseHTML(x, i); updatePainBanner();
  } else if (btn.dataset.p) {
    x.pump = x.pump === btn.dataset.p ? "" : btn.dataset.p; persist(); exEl.outerHTML = exerciseHTML(x, i);
  }
});

function updatePainBanner() {
  const w = state.activeWorkout; const b = $("#pain-banner");
  const flagged = w.exercises.filter((x) => x.rec.painFlag).map((x) => x.name);
  const ck = w.checkin && w.checkin.joints <= 1;
  if (!flagged.length && !ck) { b.style.display = "none"; return; }
  b.style.display = "";
  b.innerHTML = `${ck ? "You reported sharp joint pain. Skip or swap anything that provokes it. " : ""}${flagged.length ? `Pain logged last time on: ${esc(flagged.join(", "))}. Consider swapping.` : ""}`;
}

function updateProgressCount() {
  const w = state.activeWorkout; if (!w) return;
  const total = w.exercises.reduce((a, x) => a + x.sets.length, 0);
  const done = w.exercises.reduce((a, x) => a + x.sets.filter((s) => s.done).length, 0);
  $("#progress-count").textContent = `${done}/${total} sets done`;
}

function renderCardioBlock() {
  const w = state.activeWorkout;
  const c = w.deload ? CARDIO.deload : CARDIO[w.dayType] || CARDIO.upper;
  $("#cardio-block").innerHTML = `
    <div class="ex-head"><div><div class="ex-name">${esc(c.label)}</div><div class="ex-meta">${esc(c.plan)}</div></div></div>
    <div class="row">
      <input class="input" id="cardio-min" inputmode="numeric" placeholder="minutes" value="${esc(w.cardio.minutes)}" style="max-width:120px" />
      <button class="toggle ${w.cardio.done ? "on" : ""}" id="cardio-done">${w.cardio.done ? "Done ✓" : "Mark done"}</button>
    </div>`;
}
$("#cardio-block").addEventListener("input", (e) => { if (e.target.id === "cardio-min") { state.activeWorkout.cardio.minutes = e.target.value; persist(); } });
$("#cardio-block").addEventListener("click", (e) => {
  if (e.target.id !== "cardio-done") return;
  const c = state.activeWorkout.cardio; c.done = !c.done;
  if (c.done && !c.minutes) c.minutes = String((state.activeWorkout.deload ? CARDIO.deload : CARDIO[state.activeWorkout.dayType] || CARDIO.upper).minutes);
  persist(); renderCardioBlock();
});
$("#session-notes").addEventListener("input", (e) => { if (state.activeWorkout) { state.activeWorkout.notes = e.target.value; persist(); } });

$("#cancel-workout").addEventListener("click", async () => {
  const w = state.activeWorkout;
  const any = w && w.exercises.some((x) => x.sets.some((s) => s.done));
  if (any && !(await askConfirm("Discard this workout? Logged sets will be lost.", "Discard"))) return;
  state.activeWorkout = null; persist(); stopRest(); renderToday();
});

$("#save-session").addEventListener("click", saveSession);

function saveSession() {
  const w = state.activeWorkout; if (!w) return;
  const doneCount = w.exercises.reduce((a, x) => a + x.sets.filter((s) => s.done).length, 0);
  if (!doneCount) { flash("#save-hint", "Mark at least one set done (tap ○) before saving."); return; }
  const session = {
    id: w.id, date: w.date, dayId: w.dayId, dayName: w.dayName, meso: w.meso, week: w.week, deload: w.deload, modifier: w.modifier,
    checkin: w.checkin, durationMin: Math.round((Date.now() - w.startedAt) / 60000), notes: w.notes, cardio: w.cardio,
    exercises: w.exercises.map((x) => ({ slotId: x.slotId, exerciseId: x.exerciseId, name: x.name, repMin: x.repMin, repMax: x.repMax, targetRIR: x.targetRIR, setsPlanned: x.setsPlanned, deload: x.deload, sets: x.sets, joint: x.joint, pump: x.pump, notes: x.notes, muscles: exDef(x.exerciseId).primary }))
  };
  state.sessions.unshift(session);
  if (w.cardio.done || w.cardio.minutes) state.cardioLog[w.date] = { minutes: Number(w.cardio.minutes) || 0, done: !!w.cardio.done };
  state.activeWorkout = null;
  // Preview what the next exposure of each exercise will look like.
  const pos = position();
  const nextWeek = pos.meso === session.meso ? pos.week : 1;
  session.nextNotes = session.exercises.filter((x) => EXERCISE_BY_ID[x.exerciseId]).map((x) => {
    const ex = exDef(x.exerciseId); const slot = findSlot(x.slotId) || { repMin: x.repMin, repMax: x.repMax, sets: [x.setsPlanned, x.setsPlanned, x.setsPlanned, x.setsPlanned] };
    const r = E.recommend({ exercise: ex, slot, history: historyFor(ex.id), meso: pos.meso, week: nextWeek, options: E.loadOptions(ex, state.equipment), deloadIndex: deloadSessionsDone(pos.meso) });
    const what = r.load != null && r.load !== "" ? `${fmtLoad(ex, r.load)} × ${r.reps}` : `${r.reps} reps`;
    return `${ex.name}: ${what}${r.kind === "up" ? " (load up)" : r.kind === "down" ? " (lighter)" : ""}${x.joint === "sharp" ? " — pain logged, consider a swap" : ""}`;
  });
  ui.checkin = {}; ui.modifier = "proceed"; ui.modifierManual = false; ui.dayIndex = null; ui.advice = null;
  persist(); stopRest(); renderToday(); window.scrollTo(0, 0);
}

function findSlot(slotId) { for (const d of state.program.days) for (const s of d.slots) if (s.id === slotId) return s; return null; }

// ---------- Rest timer ----------
function startRest(sec, name) {
  ui.restEnd = Date.now() + sec * 1000;
  $("#rest-label").textContent = `Rest · ${name}`;
  $("#rest-bar").style.display = "";
  clearInterval(ui.restTimer);
  tickRest();
  ui.restTimer = setInterval(tickRest, 500);
}
function tickRest() {
  const left = Math.max(0, Math.round((ui.restEnd - Date.now()) / 1000));
  $("#rest-time").textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  if (left <= 0) { stopRest(); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch {} }
}
function stopRest() { clearInterval(ui.restTimer); ui.restTimer = null; $("#rest-bar").style.display = "none"; }
$("#rest-plus").addEventListener("click", () => { ui.restEnd += 30000; tickRest(); });
$("#rest-skip").addEventListener("click", stopRest);

// ---------- Swap (equipment-aware substitutions) ----------
function openSwap(slotId, activeIdx = null) {
  const slot = findSlot(slotId); if (!slot) return;
  const cur = exDef(slot.exerciseId);
  const subs = E.substitutes(EXERCISES, cur, state.equipment, state.profile.disliked);
  // put the suggested harder variation first (it may use a different movement pattern)
  if (cur.harderId && EXERCISE_BY_ID[cur.harderId] && E.hasEquipment(EXERCISE_BY_ID[cur.harderId], state.equipment)) {
    const h = EXERCISE_BY_ID[cur.harderId];
    const i = subs.findIndex((x) => x.id === h.id); if (i >= 0) subs.splice(i, 1);
    subs.unshift({ ...h, suggested: true });
  }
  const body = subs.length
    ? subs.map((s) => `<div class="item row space"><div><div class="ex-name">${esc(s.name)}${s.suggested ? ` <span class="pill">harder option</span>` : ""}</div><div class="muted small">${esc(s.primary.map((m) => MUSCLES[m]).join(", "))}${s.video ? ` · <a href="${esc(s.video)}" target="_blank" rel="noopener">video</a>` : ""}</div></div><button class="primary" data-pick="${s.id}">Use</button></div>`).join("")
    : `<div class="muted">No other ${esc(PATTERNS[cur.pattern] || "")} exercise fits your equipment.</div>`;
  openModal(`Swap: ${cur.name}`, `
    <div class="muted small">Same movement pattern, your equipment only. RP: keep exercises stable for the whole mesocycle; swap for pain, equipment, or a poor stimulus.</div>
    <div class="list" style="margin-top:10px">${body}</div>
    <div class="divider"></div>
    <button class="ghost" data-dislike="${cur.id}">Never suggest ${esc(cur.name)}</button>`);
  $("#modal-body").onclick = (e) => {
    const pick = e.target.closest("[data-pick]"); const dis = e.target.closest("[data-dislike]");
    if (pick) {
      slot.exerciseId = pick.dataset.pick; slot.pattern = EXERCISE_BY_ID[pick.dataset.pick].pattern;
      if (activeIdx != null && state.activeWorkout) {
        const pos = { meso: state.activeWorkout.meso, week: state.activeWorkout.week };
        state.activeWorkout.exercises[activeIdx] = buildExercise(slot, pos, state.activeWorkout.modifier);
      }
      persist(); closeModal();
      if (state.activeWorkout && activeIdx != null) renderWorkout(); else renderProgram();
    } else if (dis) {
      if (!state.profile.disliked.includes(dis.dataset.dislike)) state.profile.disliked.push(dis.dataset.dislike);
      persist(); flash("#modal-title", "Noted — won't be suggested.");
    }
  };
}

// In-app confirm (window.confirm is blocked in some embedded/standalone contexts)
function askConfirm(message, okLabel = "OK") {
  return new Promise((resolve) => {
    const box = $("#confirm");
    $("#confirm-msg").textContent = message;
    $("#confirm-ok").textContent = okLabel;
    box.style.display = "";
    const done = (v) => { box.style.display = "none"; $("#confirm-ok").onclick = $("#confirm-cancel").onclick = null; resolve(v); };
    $("#confirm-ok").onclick = () => done(true);
    $("#confirm-cancel").onclick = () => done(false);
  });
}

function openModal(title, html) { $("#modal-title").textContent = title; $("#modal-body").innerHTML = html; $("#modal").style.display = ""; }
function closeModal() { $("#modal").style.display = "none"; $("#modal-body").onclick = null; }
$("#modal-close").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });

// ---------- PROGRAM ----------
function renderProgram() {
  const pos = position();
  $("#program-name").textContent = state.program.name;
  $("#program-desc").textContent = state.program.description;
  $("#meso-strip").innerHTML = [1, 2, 3, 4, 5].map((w) => `
    <div class="meso-cell ${w === pos.week ? "current" : ""} ${w < pos.week ? "past" : ""} ${w === 5 ? "deload" : ""}">
      <div class="small">W${w}</div><div class="tiny">${w === 5 ? "Deload" : E.rirLabel(w)}</div>
    </div>`).join("");
  $("#week-guide").innerHTML = E.WEEK_GUIDE.map((g, i) => `<li class="${i + 1 === pos.week ? "now" : ""}">${esc(g)}</li>`).join("");
  $("#meso-status").textContent = `Mesocycle ${pos.meso}${pos.newMeso ? " (starts with your next session)" : ""} · Week ${pos.week} · ${pos.doneDayIds.length}/${state.program.days.length} sessions done this week. The week advances when its sessions are done; a missed day is pushed, not skipped.`;
  $("#force-deload").disabled = pos.week >= E.BLOCK_WEEKS;

  const missing = [];
  $("#program-days").innerHTML = state.program.days.map((d) => `
    <div class="card">
      <div class="h2">${esc(d.name)}</div>
      <div class="muted small">${esc(d.focus)} · ${esc((CARDIO[d.type] || CARDIO.upper).plan)}</div>
      <div class="list" style="margin-top:8px">
      ${d.slots.map((sl) => {
        const ex = exDef(sl.exerciseId);
        const ok = E.hasEquipment(ex, state.equipment);
        if (!ok) missing.push(ex.name);
        return `<div class="item slot ${ok ? "" : "flag"}">
          <div class="row space">
            <div class="ex-name">${esc(ex.name)}</div>
            <div class="row">${ex.video ? `<a class="ghost small-btn" href="${esc(ex.video)}" target="_blank" rel="noopener">Video</a>` : ""}<button class="ghost small-btn" data-swap="${sl.id}">Swap</button></div>
          </div>
          <div class="muted small">${esc(PATTERNS[ex.pattern] || "")} · ${sl.repMin}–${sl.repMax} reps${ex.perSide ? "/side" : ""} · rest ${fmtRest(restFor(ex))}</div>
          <div class="muted small">Sets W1–W4: ${sl.sets.map((n, k) => (k + 1 === pos.week ? `<strong>${n}</strong>` : n)).join(" · ")} · Deload ${E.plannedSets(sl, 5)}</div>
          ${ok ? "" : `<div class="small warn-text">Needs equipment you've turned off. Tap Swap.</div>`}
        </div>`;
      }).join("")}
      </div>
    </div>`).join("");
  const warn = $("#equip-warning");
  warn.style.display = missing.length ? "" : "none";
  warn.textContent = missing.length ? `${missing.length} exercise(s) need equipment that is turned off in Settings: ${missing.join(", ")}. Use Swap to replace them.` : "";
}

$("#program-days").addEventListener("click", (e) => { const b = e.target.closest("[data-swap]"); if (b) openSwap(b.dataset.swap); });
async function forceDeload() {
  if (!(await askConfirm("Start the deload week now? Use this when fatigue, joint aches, or performance drops pile up.", "Start deload"))) return;
  state.meso.forceDeload = true; persist(); ui.modifierManual = false;
  if (ui.tab === "program") renderProgram(); else renderToday();
}
$("#force-deload").addEventListener("click", forceDeload);
$("#new-meso").addEventListener("click", async () => {
  if (!(await askConfirm("Start a new mesocycle at Week 1? Your loads carry over; effort resets to 3 RIR.", "Start new block"))) return;
  state.meso = { number: Math.max(state.meso.number, position().meso) + 1, startedAt: todayISO(), forceDeload: false };
  persist(); renderProgram();
});

// ---------- PROGRESS ----------
function renderProgress() {
  renderWeekSummary();
  renderBodyweight();
  renderLiftSelect();
  renderVolume();
  renderSessions();
}

function renderWeekSummary() {
  const today = todayISO(); const mon = mondayOf(today); const sun = addDays(mon, 6);
  const prevMon = addDays(mon, -7);
  const wk = state.sessions.filter((s) => s.date >= mon && s.date <= sun);
  const sets = wk.reduce((a, s) => a + s.exercises.reduce((b, x) => b + x.sets.filter((z) => z.done).length, 0), 0);
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const bwThis = avg(state.bodyMetrics.filter((b) => b.date >= mon && b.date <= sun).map((b) => b.weight));
  const bwPrev = avg(state.bodyMetrics.filter((b) => b.date >= prevMon && b.date < mon).map((b) => b.weight));
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter((d) => d <= today);
  const cal = days.filter((d) => state.nutritionLog[d]?.calories).length;
  const pro = days.filter((d) => state.nutritionLog[d]?.protein).length;
  const cardioMin = Object.entries(state.cardioLog).filter(([d]) => d >= mon && d <= sun).reduce((a, [, c]) => a + (Number(c.minutes) || 0), 0);
  const ck = Object.entries(state.checkins).filter(([d]) => d >= mon && d <= sun).map(([, c]) => avg(["sleep", "energy", "soreness", "joints", "motivation"].map((k) => c[k]).filter(Boolean)));
  const pos = position();
  const stat = (label, val) => `<div class="stat"><div class="tiny muted">${label}</div><div class="stat-v">${val}</div></div>`;
  $("#week-summary").innerHTML =
    stat("Sessions", `${wk.length}/${state.program.days.length}`) +
    stat("Working sets", sets) +
    stat("Training week", `M${pos.meso} · W${pos.week}`) +
    stat("Avg weight", bwThis ? `${bwThis.toFixed(1)}${bwPrev ? ` <span class="small ${bwThis - bwPrev <= 0 ? "good" : "bad"}">${bwThis - bwPrev > 0 ? "+" : ""}${(bwThis - bwPrev).toFixed(1)}</span>` : ""}` : "—") +
    stat("Calories / protein days", `${cal} / ${pro} of ${days.length}`) +
    stat("Cardio", `${cardioMin} min`) +
    stat("Readiness", ck.length ? `${avg(ck.filter(Boolean)).toFixed(1)}/5` : "—");
}

function renderBodyweight() {
  const t = E.weightTrend(state.bodyMetrics, state.profile.targetWeight);
  const box = $("#bw-trend");
  box.className = "advice" + (t.status === "on-track" || t.status === "goal" ? " ok" : t.status === "fast" || t.status === "slow" ? " warn" : "");
  box.innerHTML = `${t.currentAvg ? `<strong>${t.currentAvg} ${U()}</strong> (7-day avg)${t.ratePerWeek != null ? ` · ${t.ratePerWeek > 0 ? "+" : ""}${t.ratePerWeek} ${U()}/week` : ""}${t.etaWeeks ? ` · ~${t.etaWeeks} weeks to ${state.profile.targetWeight}` : ""}<br>` : ""}${esc(t.message)}`;
  const ra = E.rollingAverage(state.bodyMetrics).slice(-60);
  drawLine($("#bw-chart"), ra.map((r) => r.date.slice(5)), [
    { values: ra.map((r) => r.weight), color: "#64748b", dots: true, line: false },
    { values: ra.map((r) => r.avg), color: "#60a5fa" }
  ], { target: state.profile.targetWeight, empty: "Log your weight to see the trend" });
}

$("#bw-add").addEventListener("click", () => {
  if (!logWeight($("#bw-input").value, $("#waist-input").value)) { flash("#bw-status", "Enter a valid weight."); return; }
  $("#bw-input").value = ""; $("#waist-input").value = ""; flash("#bw-status", "Saved."); renderProgress();
});

function renderLiftSelect() {
  const sel = $("#lift-select");
  const seen = new Map();
  for (const s of state.sessions) for (const x of s.exercises) if (x.sets.some((z) => z.done) && !seen.has(x.exerciseId)) seen.set(x.exerciseId, x.name);
  const prev = sel.value;
  sel.innerHTML = seen.size ? [...seen].map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join("") : `<option value="">No lifts logged yet</option>`;
  if (prev && seen.has(prev)) sel.value = prev;
  drawLift();
}
$("#lift-select").addEventListener("change", drawLift);
function drawLift() {
  const id = $("#lift-select").value;
  const pts = [...state.sessions].reverse().flatMap((s) => s.exercises.filter((x) => x.exerciseId === id && !s.deload).map((x) => ({ date: s.date, v: E.exposurePerf({ ...x, targetRIR: x.targetRIR ?? 2 }) }))).filter((p) => p.v);
  const ex = exDef(id);
  drawLine($("#lift-chart"), pts.map((p) => p.date.slice(5)), [{ values: pts.map((p) => Math.round(p.v * 10) / 10), color: "#34d399", dots: true }],
    { empty: id ? "Log this lift twice to see a trend" : "No lifts logged yet", unit: ex.loadType === "bodyweight" ? "reps" : "" });
}

function renderVolume() {
  const mon = mondayOf(todayISO()); const sun = addDays(mon, 6);
  const done = E.setsPerMuscle(state.sessions, EXERCISE_BY_ID, mon, sun);
  const pos = position();
  const planned = E.plannedSetsPerMuscle(state.program, EXERCISE_BY_ID, pos.week);
  const keys = Object.keys(planned).sort((a, b) => planned[b] - planned[a]);
  $("#volume-note").textContent = `Completed this calendar week vs. the Week ${pos.week} plan${pos.week >= E.BLOCK_WEEKS ? " (deload)" : ""}.`;
  $("#volume-bars").innerHTML = keys.map((k) => {
    const p = planned[k], d = done[k] || 0, pct = Math.min(100, (d / Math.max(p, 1)) * 100);
    return `<div class="vbar"><div class="vbar-label small">${esc(MUSCLES[k] || k)}</div><div class="vbar-track"><div class="vbar-fill" style="width:${pct}%"></div></div><div class="small muted vbar-n">${d}/${p}</div></div>`;
  }).join("");
}

function renderSessions() {
  const box = $("#sessions-list");
  if (!state.sessions.length) { box.innerHTML = `<div class="muted small">No sessions yet. Finish a workout and it shows up here.</div>`; return; }
  box.innerHTML = state.sessions.slice(0, 20).map((s) => {
    const sets = s.exercises.reduce((a, x) => a + x.sets.filter((z) => z.done).length, 0);
    return `<div class="item row space"><div><div class="ex-name">${esc(s.dayName)}</div><div class="muted small">${esc(s.date)} · ${s.legacy ? "imported" : `M${s.meso} W${s.week}`}${s.deload ? " · deload" : ""} · ${sets} sets</div></div>
      <div class="row"><button class="ghost small-btn" data-open="${s.id}">Open</button><button class="ghost small-btn" data-del="${s.id}">Delete</button></div></div>`;
  }).join("");
}
$("#sessions-list").addEventListener("click", async (e) => {
  const o = e.target.closest("[data-open]"); const d = e.target.closest("[data-del]");
  if (o) openSession(o.dataset.open);
  if (d && (await askConfirm("Delete this session? This also affects progression suggestions.", "Delete"))) {
    state.sessions = state.sessions.filter((s) => s.id !== d.dataset.del); persist(); renderProgress();
  }
});

function openSession(id) {
  const s = state.sessions.find((x) => x.id === id); if (!s) return;
  openModal(`${s.dayName} · ${s.date}`, `
    <div class="muted small">${s.legacy ? "Imported from TrainLog v1" : `Meso ${s.meso} · Week ${s.week}`}${s.deload ? " · Deload" : ""}${s.durationMin ? ` · ${s.durationMin} min` : ""}${s.checkin?.action ? ` · Check-in: ${esc(E.ACTIONS[s.checkin.action]?.label || "")}` : ""}</div>
    ${s.exercises.map((x) => {
      const ex = exDef(x.exerciseId);
      return `<div class="item"><div class="ex-name">${esc(x.name)}</div><div class="muted small">${x.sets.map((z) => `${z.done ? "" : "(skipped) "}${ex.loadType === "bodyweight" ? "" : (z.load === "" ? "?" : z.load) + "×"}${z.reps === "" ? "?" : z.reps}${z.rir !== "" && z.rir != null ? " @" + z.rir + " RIR" : ""}`).join(" · ")}${x.joint && x.joint !== "none" ? ` · joints: ${esc(x.joint)}` : ""}${x.notes ? ` · ${esc(x.notes)}` : ""}</div></div>`;
    }).join("")}
    ${s.cardio?.minutes ? `<div class="muted small">Cardio: ${esc(s.cardio.minutes)} min</div>` : ""}
    ${s.notes ? `<div class="muted small">Notes: ${esc(s.notes)}</div>` : ""}
    ${s.nextNotes?.length ? `<div class="divider"></div><div class="h2">Next time</div><ul class="muted small tight">${s.nextNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}`);
}

// ---------- Charts (canvas, DPR-aware) ----------
function drawLine(canvas, labels, series, opts = {}) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 340, h = canvas.clientHeight || 200;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  ctx.font = "12px -apple-system, system-ui, sans-serif"; ctx.fillStyle = "#94a3b8";
  if (all.length < 1) { ctx.fillText(opts.empty || "No data yet", 12, 24); return; }
  if (opts.target && all.length) all.push(opts.target);
  let min = Math.min(...all), max = Math.max(...all);
  if (max - min < 1) { max += 1; min -= 1; }
  const padL = 40, padR = 10, padT = 10, padB = 24;
  const X = (i) => padL + (labels.length <= 1 ? (w - padL - padR) / 2 : (i * (w - padL - padR)) / (labels.length - 1));
  const Y = (v) => padT + ((max - v) * (h - padT - padB)) / (max - min);
  ctx.strokeStyle = "#1f2a44"; ctx.lineWidth = 1;
  for (let k = 0; k <= 3; k++) { const v = min + ((max - min) * k) / 3; const y = Y(v); ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke(); ctx.fillText(v.toFixed(max - min < 6 ? 1 : 0), 4, y + 4); }
  if (opts.target) { ctx.setLineDash([4, 4]); ctx.strokeStyle = "#f59e0b"; ctx.beginPath(); ctx.moveTo(padL, Y(opts.target)); ctx.lineTo(w - padR, Y(opts.target)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = "#f59e0b"; ctx.fillText("goal", w - padR - 28, Y(opts.target) - 4); ctx.fillStyle = "#94a3b8"; }
  for (const s of series) {
    ctx.strokeStyle = s.color; ctx.fillStyle = s.color; ctx.lineWidth = 2;
    if (s.line !== false) { ctx.beginPath(); s.values.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v)))); ctx.stroke(); }
    if (s.dots) s.values.forEach((v, i) => { ctx.beginPath(); ctx.arc(X(i), Y(v), 2.5, 0, Math.PI * 2); ctx.fill(); });
  }
  ctx.fillStyle = "#94a3b8";
  const step = Math.max(1, Math.ceil(labels.length / 5));
  for (let i = 0; i < labels.length; i += step) ctx.fillText(labels[i], Math.min(X(i) - 14, w - 40), h - 6);
}

// ---------- SETTINGS ----------
function renderSettings() {
  const p = state.profile;
  const field = (id, label, value, type = "number", extra = "") => `<div><label class="label" for="${id}">${label}</label><input class="input" id="${id}" type="${type}" value="${esc(value ?? "")}" ${extra} /></div>`;
  $("#profile-form").innerHTML =
    field("pf-age", "Age", p.age) +
    `<div><label class="label" for="pf-sex">Sex</label><select class="input" id="pf-sex"><option value="male" ${p.sex === "male" ? "selected" : ""}>Male</option><option value="female" ${p.sex === "female" ? "selected" : ""}>Female</option></select></div>` +
    field("pf-height", "Height (inches)", p.heightIn) +
    field("pf-start", `Starting weight (${U()})`, p.startWeight, "number", 'step="0.1"') +
    field("pf-target", `Target weight (${U()})`, p.targetWeight, "number", 'step="0.1"') +
    `<div><label class="label" for="pf-exp">Experience</label><select class="input" id="pf-exp">${["beginner", "intermediate", "advanced"].map((x) => `<option ${p.experience === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>` +
    field("pf-session", "Session length (min)", p.sessionMinutes) +
    field("pf-sleep", "Typical sleep (hours)", p.sleepHours, "number", 'step="0.5"') +
    field("pf-cal", "Calorie target (kcal/day)", p.calorieTarget) +
    field("pf-protein", "Protein target (g/day)", p.proteinTarget) +
    field("pf-steps", "Daily steps target", p.stepsTarget) +
    field("pf-cardio", "Cardio preference", p.cardioPreference, "text");
  $("#pf-injuries").value = p.injuries || "";
  const prio = ["chest", "back", "side_delts", "rear_delts", "triceps", "biceps", "quads", "hamstrings", "glutes", "calves", "abs"];
  $("#priority-chips").innerHTML = prio.map((m) => `<button class="chip ${p.priorities.includes(m) ? "on" : ""}" data-prio="${m}">${MUSCLES[m]}</button>`).join("");
  $("#disliked-list").innerHTML = p.disliked.length ? `Never suggested: ${p.disliked.map((id) => `${esc(exDef(id).name)} <a href="#" data-undislike="${id}">undo</a>`).join(", ")}` : "";

  const q = state.equipment;
  $("#equipment-form").innerHTML = `
    <div><label class="label" for="eq-db">Dumbbell pairs (lb each, comma-separated)</label><input class="input" id="eq-db" value="${esc(q.dumbbells.join(", "))}" /></div>
    <div><label class="label" for="eq-plates">Loose plates (every plate, comma-separated)</label><input class="input" id="eq-plates" value="${esc(q.plates.join(", "))}" /></div>
    <div><label class="label"><input type="checkbox" id="eq-sunny" ${q.sunny.enabled ? "checked" : ""}/> Sunny SF-HG92401 plate-loaded station</label>
      <label class="label small" for="eq-sunny-max">Plate holder max (lb)</label><input class="input" id="eq-sunny-max" type="number" value="${esc(q.sunny.holderMax)}" /></div>
    <div><label class="label"><input type="checkbox" id="eq-marcy" ${q.marcy.enabled ? "checked" : ""}/> Marcy 150 lb stack home gym</label>
      <div class="row"><input class="input" id="eq-marcy-max" type="number" value="${esc(q.marcy.max)}" aria-label="Stack max" style="max-width:110px" /><input class="input" id="eq-marcy-step" type="number" value="${esc(q.marcy.step)}" aria-label="Stack step" style="max-width:110px" /></div>
      <div class="muted small">Stack max · pin step</div></div>
    <div><label class="label"><input type="checkbox" id="eq-tread" ${q.treadmill ? "checked" : ""}/> Treadmill</label></div>`;

  $("#units").value = state.units;
  $("#auto-rest").value = state.autoRest ? "1" : "0";
  $("#about-text").innerHTML = `${esc(DISCLAIMER)}<br><br>Training logic follows the Renaissance Periodization material supplied with this project: 2-reps-from-failure style effort targets, rising volume across a 4-week block, a deload in week 5, rep-first progression, and fat loss at about 1–2 lb per week.`;
}

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const numList = (v) => String(v).split(/[ ,;]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);
$("#view-settings").addEventListener("change", (e) => {
  const id = e.target.id; const v = e.target.value; const p = state.profile; const q = state.equipment;
  const map = { "pf-age": "age", "pf-height": "heightIn", "pf-start": "startWeight", "pf-target": "targetWeight", "pf-session": "sessionMinutes", "pf-sleep": "sleepHours", "pf-cal": "calorieTarget", "pf-protein": "proteinTarget", "pf-steps": "stepsTarget" };
  if (map[id]) p[map[id]] = num(v);
  else if (id === "pf-sex") p.sex = v;
  else if (id === "pf-exp") p.experience = v;
  else if (id === "pf-cardio") p.cardioPreference = v;
  else if (id === "pf-injuries") p.injuries = v;
  else if (id === "eq-db") q.dumbbells = numList(v);
  else if (id === "eq-plates") q.plates = numList(v);
  else if (id === "eq-sunny") q.sunny.enabled = e.target.checked;
  else if (id === "eq-sunny-max") q.sunny.holderMax = num(v) || 200;
  else if (id === "eq-marcy") q.marcy.enabled = e.target.checked;
  else if (id === "eq-marcy-max") q.marcy.max = num(v) || 150;
  else if (id === "eq-marcy-step") q.marcy.step = num(v) || 10;
  else if (id === "eq-tread") q.treadmill = e.target.checked;
  else if (id === "units") state.units = v;
  else if (id === "auto-rest") state.autoRest = v === "1";
  else if (id === "import-file") return importData(e);
  else return;
  persist(); flash("#settings-status", "Saved.");
  if (id.startsWith("eq-")) renderSettings();
});
$("#view-settings").addEventListener("click", (e) => {
  const c = e.target.closest("[data-prio]");
  if (c) { const p = state.profile; const m = c.dataset.prio; p.priorities = p.priorities.includes(m) ? p.priorities.filter((x) => x !== m) : [...p.priorities, m]; persist(); renderSettings(); }
  const u = e.target.closest("[data-undislike]");
  if (u) { e.preventDefault(); state.profile.disliked = state.profile.disliked.filter((x) => x !== u.dataset.undislike); persist(); renderSettings(); }
});

$("#export-data").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `trainlog-backup-${todayISO()}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  flash("#settings-status", "Backup downloaded. If nothing downloaded, use Copy backup.");
});
$("#copy-data").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(JSON.stringify(state)); flash("#settings-status", "Backup copied. Paste it into a note or email to yourself."); }
  catch { flash("#settings-status", "Copy was blocked here. Use Export backup instead."); }
});
$("#paste-import").addEventListener("click", () => {
  openModal("Restore from pasted backup", `<textarea class="input" id="paste-box" rows="6" placeholder="Paste backup text here"></textarea><button class="primary" id="paste-go" style="margin-top:10px">Restore</button>`);
  $("#paste-go").onclick = () => {
    try { const obj = JSON.parse($("#paste-box").value); if (!obj || !(obj.sessions || obj.bodyweight || obj.bodyMetrics)) throw 0; state = migrate(obj); persist(); closeModal(); renderSettings(); flash("#settings-status", "Backup restored."); }
    catch { flash("#modal-title", "That isn't a TrainLog backup."); }
  };
});
function importData(e) {
  const file = e.target.files && e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      if (!obj || typeof obj !== "object" || !(obj.sessions || obj.bodyweight || obj.bodyMetrics)) throw new Error("not a TrainLog backup");
      state = migrate(obj); persist(); renderSettings(); flash("#settings-status", "Backup imported.");
    } catch { flash("#settings-status", "Import failed: not a TrainLog backup file."); }
  };
  reader.readAsText(file); e.target.value = "";
}
$("#reset-data").addEventListener("click", async () => {
  if (!(await askConfirm("Erase all TrainLog data on this device? Export a backup first if you want to keep it.", "Erase everything"))) return;
  state = defaultState(); persist(); ui.checkin = {}; renderSettings(); flash("#settings-status", "Reset complete.");
});

// ---------- boot ----------
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./service-worker.js").catch(() => {});
}
showView("today");
window.__trainlog = { get state() { return state; } }; // for debugging / tests
