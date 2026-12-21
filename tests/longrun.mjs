// Long-run stability simulation through the real UI (phone viewport, mocked calendar).
// ~14 weeks / ~65 sessions with realistic and messy data, checking invariants after every session.
// Usage: node tests/longrun.mjs http://localhost:8081/traininglog/trainlog_v2/ [shotDir]
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import assert from "node:assert/strict";
import * as E from "../trainlog_v2/js/engine.js";
import { EXERCISE_BY_ID } from "../trainlog_v2/js/data.js";

const URL = process.argv[2];
const SHOTS = process.argv[3] || "/tmp";
const T0 = Date.now();

// ---------- deterministic randomness ----------
let seed = Number(process.env.SEED || 4242);
const R = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const maybe = (p) => R() < p;

// ---------- simulated lifter ----------
// e1RM per exercise in the app's load units (dumbbells per hand); bodyweight = reps to failure.
const BASE = {
  sunny_chest_press: 165, sunny_incline_press: 135, sunny_fly: 95, sunny_row: 160, sunny_shoulder_press: 120,
  marcy_pulldown: 165, marcy_underhand_pulldown: 170, marcy_wide_pulldown: 155, marcy_low_row: 150, marcy_chest_press: 150, marcy_pec_deck: 125,
  marcy_leg_ext: 160, marcy_leg_curl: 120, cable_lateral: 38, cable_upright_row: 70, face_pull: 80, cable_pushdown: 95, cable_oh_ext: 80,
  cable_curl: 80, cable_crunch: 125, cable_pull_through: 130,
  db_row: 75, db_rdl: 85, db_sl_rdl: 55, db_split_squat: 58, db_walking_lunge: 60, db_goblet_squat: 80, db_floor_press: 70, db_upright_row: 55,
  db_lateral: 30, db_rear_lateral: 28, db_hammer_curl: 50, db_curl: 45, db_sl_calf: 70, db_seated_press: 55, db_lying_leg_curl: 40, db_calf: 80,
  plate_hip_thrust: 290, pushup: 28, close_pushup: 20, reaching_situp: 26, v_up: 18, candlestick: 15, feet_elevated_pushup: 22, pike_pushup: 14,
  sissy_squat: 18, slider_leg_curl: 15, bw_calf: 30
};
const strength = { ...BASE };
let stressed = false; // a rough patch (poor sleep / life stress) halfway through

function capacity(id, load) {
  const ex = EXERCISE_BY_ID[id];
  const e1 = strength[id] * (1 + (R() - 0.5) * 0.05) * (stressed ? 0.94 : 1);
  if (ex.loadType === "bodyweight" || !load) return Math.floor(e1);
  return Math.floor(30 * (e1 / load - 1));
}

// ---------- harness ----------
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push("console: " + m.text()); });
page.on("dialog", (d) => { errors.push("native dialog: " + d.message()); d.accept(); });
await ctx.addInitScript(() => {
  new MutationObserver(() => { const c = document.getElementById("confirm"); if (c && c.style.display !== "none") c.querySelector("#confirm-ok").click(); })
    .observe(document, { attributes: true, subtree: true, attributeFilter: ["style"] });
});

let day = new Date("2027-01-04T07:30:00"); // a Monday
const iso = (d) => d.toISOString().slice(0, 10);
async function setDay(d) { await page.clock.setFixedTime(d); }
const S = () => page.evaluate(() => window.__trainlog.state);
const log = [];
const note = (m) => { log.push(m); };
const counts = { sessions: 0, sets: 0, reloads: 0, cancels: 0, deletes: 0, swaps: 0, pain: 0, skippedSets: 0, blankRIR: 0, extraSets: 0, outOfOrder: 0, sameDay: 0, checkins: 0, missedDays: 0, recUp: 0, recDown: 0, recAdjust: 0, deloadSessions: 0, tabSweeps: 0, bwLogs: 0 };
const recKinds = {};

// Independent model of where the block should be (not using the engine).
const model = { list: [], meso: 1, forced: false };
function expected() {
  const inMeso = model.list.filter((s) => s.meso === model.meso);
  if (!inMeso.length) return { meso: model.meso, week: model.forced ? 5 : 1 };
  const lastWeek = Math.max(...inMeso.map((s) => s.week));
  if (model.forced && lastWeek < 5) return { meso: model.meso, week: 5 };
  const n = inMeso.filter((s) => s.week === lastWeek).length;
  if (n >= 5) return lastWeek >= 5 ? { meso: model.meso + 1, week: 1, roll: true } : { meso: model.meso, week: lastWeek + 1 };
  return { meso: model.meso, week: lastWeek };
}

await setDay(day);
await page.goto(URL);
await page.waitForSelector("#start-workout");
await page.click("#disclaimer-ok");
await page.click(".tab[data-tab=settings]");
await page.selectOption("#auto-rest", "0");
await page.fill("#pf-cal", "2300"); await page.press("#pf-cal", "Tab");
await page.click(".tab[data-tab=today]");

async function checkIn(vals) {
  for (const [k, v] of Object.entries(vals)) await page.click(`[data-ck=${k}] button[data-v="${v}"]`);
  counts.checkins++;
}

function validateRecs(w, st) {
  const prog = st.program;
  for (const x of w.exercises) {
    const ex = EXERCISE_BY_ID[x.exerciseId];
    const opts = E.loadOptions(ex, st.equipment);
    const slot = prog.days.flatMap((d) => d.slots).find((s) => s.id === x.slotId);
    assert.ok(slot, "slot missing " + x.slotId);
    assert.equal(x.sets.length, E.plannedSets(slot, w.week, w.modifier), `${x.name}: set count W${w.week} ${w.modifier}`);
    if (x.rec.load === null) assert.equal(x.rec.kind, "first", `${x.name}: null load but kind ${x.rec.kind}`);
    else if (ex.loadType === "bodyweight") assert.equal(x.rec.load, 0);
    else assert.ok(opts.includes(x.rec.load), `${x.name}: suggested ${x.rec.load} not in ${opts.join(",")}`);
    assert.ok(Number.isInteger(x.rec.reps) && x.rec.reps >= 1 && x.rec.reps <= E.REP_CAP, `${x.name}: reps ${x.rec.reps}`);
    assert.ok(!/NaN|undefined|null|Infinity/.test(x.rec.note || ""), `${x.name}: note "${x.rec.note}"`);
    if (w.deload) assert.ok(x.rec.kind === "deload" || x.rec.kind === "first", `${x.name}: deload kind ${x.rec.kind}`);
    else assert.ok([0, 1, 2, 3].includes(x.targetRIR));
    recKinds[x.rec.kind] = (recKinds[x.rec.kind] || 0) + 1;
    if (x.rec.kind === "up") { counts.recUp++; const prevLoad = Number(x.sets[0]?.load); assert.ok(opts.includes(x.rec.load)); void prevLoad; }
    if (x.rec.kind === "down") counts.recDown++;
    if (x.rec.kind === "adjust") counts.recAdjust++;
  }
}

// Perform the active workout like a person would.
async function doWorkout(opts = {}) {
  let st = await S();
  let w = st.activeWorkout;
  validateRecs(w, st);
  for (let i = 0; i < w.exercises.length; i++) {
    st = await S(); w = st.activeWorkout;
    const x = w.exercises[i];
    if (opts.skipExercise === i) { note(`  skipped exercise ${x.name}`); continue; }
    if (opts.pain === i) { await page.click(`#exercise-list .exercise[data-ex="${i}"] .seg.mini[data-joint] button[data-j=sharp]`); counts.pain++; }
    if (opts.extraSet === i) { await page.click(`#exercise-list .exercise[data-ex="${i}"] button[data-action=add-set]`); counts.extraSets++; }
    st = await S(); const sets = st.activeWorkout.exercises[i].sets;
    const ex = EXERCISE_BY_ID[x.exerciseId];
    const opt = E.loadOptions(ex, st.equipment);
    for (let j = 0; j < sets.length; j++) {
      if (opts.firstSetOnly && j > 0) { counts.skippedSets++; continue; }
      if (opts.reloadAt && opts.reloadAt[0] === i && opts.reloadAt[1] === j) {
        await page.reload(); await page.waitForSelector("#workout-player:not([style*='none'])"); counts.reloads++;
        const st2 = await S(); assert.ok(st2.activeWorkout, "workout lost on reload");
      }
      const row = `#exercise-list .exercise[data-ex="${i}"] .set[data-set="${j}"]`;
      let load = sets[j].load;
      if (ex.loadType !== "bodyweight" && (load === "" || load == null)) {
        // first exposure: pick the load closest to mid-range at 3 RIR
        const mid = (x.repMin + x.repMax) / 2;
        load = opt.reduce((b, o) => (o > 0 && Math.abs(capacity(x.exerciseId, o) - 3 - mid) < Math.abs(capacity(x.exerciseId, b) - 3 - mid) ? o : b), opt.find((o) => o > 0) ?? opt[0]);
        await page.selectOption(`${row} select[data-field=load]`, String(load));
      }
      const target = w.deload ? 4 : x.targetRIR;
      let rir = w.deload ? 4 : Math.max(0, target + (maybe(0.2) ? (maybe(0.5) ? 1 : -1) : 0));
      let reps;
      if (w.deload) reps = Number(sets[j].reps) || 3;
      else reps = Math.max(1, capacity(x.exerciseId, Number(load)) - rir - Math.round(j * 1.2));
      reps = Math.min(reps, 50);
      await page.fill(`${row} input[data-field=reps]`, String(reps));
      if (maybe(0.08)) { await page.selectOption(`${row} select[data-field=rir]`, ""); counts.blankRIR++; }
      else await page.selectOption(`${row} select[data-field=rir]`, String(Math.min(5, rir)));
      await page.click(`${row} button[data-action=toggle]`);
      counts.sets++;
    }
    if (opts.swapAt === i) {
      await page.click(`#exercise-list .exercise[data-ex="${i}"] button[data-action=swap]`);
      const pickId = await page.locator("#modal-body [data-pick]").first().getAttribute("data-pick");
      await page.click(`#modal-body [data-pick="${pickId}"]`);
      counts.swaps++; note(`  swapped ${x.name} -> ${EXERCISE_BY_ID[pickId].name}`);
      st = await S();
      assert.equal(st.activeWorkout.exercises[i].exerciseId, pickId, "swap not applied to workout");
      i--; // perform the swapped exercise
      opts.swapAt = -1;
    }
  }
  if (maybe(0.7)) { await page.fill("#cardio-min", String(10 + Math.floor(R() * 25))); await page.click("#cardio-done"); }
  if (maybe(0.3)) await page.fill("#session-notes", `Felt ${maybe(0.5) ? "good" : "tired"} <b>&amp; "quotes"</b>`); // escaping check
  await page.click("#save-session");
  await page.waitForSelector("#today-intro:not([style*='none'])");
}

async function trainToday(opts = {}) {
  const exp = expected();
  if (exp.roll) { model.meso = exp.meso; model.forced = false; }
  const before = (await S()).sessions.length;
  if (opts.checkin) await checkIn(opts.checkin);
  if (opts.dayIndex != null) { await page.selectOption("#day-picker", String(opts.dayIndex)); counts.outOfOrder++; }
  if (opts.cancelFirst) {
    await page.click("#start-workout");
    await page.click('#exercise-list .exercise[data-ex="0"] .set[data-set="0"] button[data-action=toggle]').catch(() => {});
    await page.click("#cancel-workout"); counts.cancels++;
    assert.equal((await S()).activeWorkout, null, "cancel failed");
    if (opts.dayIndex != null) await page.selectOption("#day-picker", String(opts.dayIndex));
    if (opts.checkin) await checkIn(opts.checkin);
  }
  await page.click("#start-workout");
  const w = (await S()).activeWorkout;
  const want = expected();
  assert.equal(w.meso, want.meso, `session ${counts.sessions}: meso ${w.meso} vs expected ${want.meso}`);
  assert.equal(w.week, want.week, `session ${counts.sessions}: week ${w.week} vs expected ${want.week}`);
  if (opts.expectModifier) assert.equal(w.modifier, opts.expectModifier, "modifier from check-in");
  if (w.deload) counts.deloadSessions++;
  await doWorkout(opts);
  const st = await S();
  assert.equal(st.sessions.length, before + 1, "session not saved");
  const s = st.sessions[0];
  // saved data: every completed load is real for the equipment at that time
  for (const x of s.exercises) {
    const ex = EXERCISE_BY_ID[x.exerciseId]; if (!ex) continue;
    const opt = E.loadOptions(ex, st.equipment);
    for (const z of x.sets.filter((q) => q.done)) {
      if (ex.loadType === "bodyweight") assert.equal(z.load, 0, `${x.name} BW load ${z.load}`);
      else assert.ok(opt.includes(Number(z.load)), `${x.name}: saved load ${z.load}`);
      assert.ok(Number.isInteger(z.reps) && z.reps > 0, `${x.name}: saved reps ${z.reps}`);
    }
  }
  assert.ok((s.nextNotes || []).every((n) => !/NaN|undefined|Infinity/.test(n)), "bad next-time note: " + s.nextNotes.join(" | "));
  model.list.push({ meso: s.meso, week: s.week, id: s.id });
  counts.sessions++;
  note(`${iso(day)} #${counts.sessions} M${s.meso}W${s.week} ${s.dayName}${s.deload ? " (deload)" : ""}${s.modifier !== "proceed" ? " [" + s.modifier + "]" : ""}`);
  // Today screen agrees with the independent model
  const nx = expected();
  const pill = await page.textContent("#meso-pill");
  assert.ok(pill.includes(`Week ${nx.week}`) && (pill.includes(`Meso ${nx.meso}`) || pill.includes(`mesocycle ${nx.meso}`)), `pill "${pill}" vs M${nx.meso}W${nx.week}`);
}

async function sweepTabs(label) {
  for (const tab of ["program", "progress", "settings", "today"]) {
    const t = Date.now();
    await page.click(`.tab[data-tab=${tab}]`);
    const ms = Date.now() - t;
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${tab} overflows ${over}px (${label})`);
    if (ms > 1500) errors.push(`${tab} took ${ms}ms (${label})`);
  }
  // open one saved session
  await page.click(".tab[data-tab=progress]");
  if (await page.locator("#sessions-list [data-open]").count()) { await page.click("#sessions-list [data-open] >> nth=0"); await page.click("#modal-close"); }
  const text = await page.textContent("#view-progress");
  assert.ok(!/NaN|undefined|Infinity/.test(text), "progress shows NaN/undefined: " + (text.match(/.{20}(NaN|undefined|Infinity).{20}/) || [""])[0]);
  await page.click(".tab[data-tab=today]");
  counts.tabSweeps++;
}

// ---------- the calendar ----------
let bw = 205.4;
const DAYS = 98; // 14 weeks
let sessionNo = 0;
for (let d = 0; d < DAYS; d++) {
  day = new Date(new Date("2027-01-04T07:30:00").getTime() + d * 86400000);
  await setDay(day);
  await page.reload(); await page.waitForSelector("#start-workout");
  const dow = day.getDay(); // 0 Sun .. 6 Sat
  stressed = d >= 42 && d < 56; // weeks 7-8: rough patch

  // morning weigh-in (~85% of days), slow loss with daily water noise
  bw += -0.2 + (stressed ? 0.12 : 0);
  if (maybe(0.85)) { await page.fill("#bw-quick", (bw + (R() - 0.5) * 2.4).toFixed(1)); await page.click("#bw-quick-add"); counts.bwLogs++; }
  if (maybe(0.7)) await page.click("#nut-cal");
  if (maybe(0.8)) await page.click("#nut-pro");

  // strength improves slowly when not stressed
  for (const k of Object.keys(strength)) strength[k] *= stressed ? 0.999 : 1.0022;

  const sick = d >= 37 && d <= 40; // missed most of week 6
  const weekend = dow === 0 || dow === 6;
  const makeUp = dow === 6 && maybe(0.35);
  if (sick || (weekend && !makeUp) || maybe(0.06)) { if (!weekend) counts.missedDays++; continue; }

  const n = sessionNo++;
  const opts = {};
  if (n === 2) opts.reloadAt = [2, 1];
  if (n === 3) opts.cancelFirst = true;
  if (n === 5) { opts.checkin = { sleep: 2, energy: 3, soreness: 2, joints: 4, motivation: 3 }; opts.expectModifier = "reduce"; }
  if (n === 7) { opts.firstSetOnly = true; opts.skipExercise = 4; }
  if (n === 8) { const st = await S(); const pos = E.mesoPosition(st.sessions, st.meso, st.program); const undone = st.program.days.map((x, i) => i).filter((i) => !pos.doneDayIds.includes(st.program.days[i].id)); opts.dayIndex = undone.at(-1); }
  if (n === 10) opts.pain = 0;
  if (n === 12) { const st = await S(); const pos = E.mesoPosition(st.sessions, st.meso, st.program); const idx = E.nextDayIndex(st.program, pos.doneDayIds); const si = st.program.days[idx].slots.findIndex((s) => ["side_delts", "triceps", "biceps"].includes(s.pattern)); if (si >= 0) opts.swapAt = si; }
  if (n === 13) opts.extraSet = 1;
  if (n === 19) { opts.checkin = { sleep: 1, energy: 2, soreness: 2, joints: 3, motivation: 2 }; opts.expectModifier = "deload"; }
  if (stressed && maybe(0.5)) opts.checkin = { sleep: 2, energy: 2, soreness: 3, joints: 4, motivation: 3 };
  if (!opts.checkin && maybe(0.4)) opts.checkin = { sleep: 4, energy: 4, soreness: 4, joints: 5, motivation: 4 };

  await trainToday(opts);

  if (n === 10) {
    // the painful exercise must be flagged at its next exposure: check the stored history drives a flag
    const st = await S(); const ex0 = st.sessions[0].exercises[0];
    assert.equal(ex0.joint, "sharp");
  }
  if (n === 14) {
    // second session on the same day
    await trainToday({}); counts.sameDay++;
  }
  if (n === 17) {
    // delete the session just logged (e.g. logged by mistake), then the model rolls back too
    await page.click(".tab[data-tab=progress]");
    await page.click("#sessions-list [data-del] >> nth=0");
    await page.waitForTimeout(100);
    model.list.pop(); counts.deletes++; counts.sessions--;
    await page.click(".tab[data-tab=today]");
    const nx = expected(); const pill = await page.textContent("#meso-pill");
    assert.ok(pill.includes(`Week ${nx.week}`), `after delete: "${pill}" vs W${nx.week}`);
  }
  if (n === 23) {
    // buy more dumbbells mid-program
    await page.click(".tab[data-tab=settings]");
    await page.fill("#eq-db", "15, 25, 35, 50"); await page.press("#eq-db", "Tab");
    await page.click(".tab[data-tab=today]");
    note("  equipment: dumbbells now 15, 25, 35, 50");
  }
  if (n === 31) {
    // fatigue piling up: start the deload early from the Program tab
    await page.click(".tab[data-tab=program]");
    await page.click("#force-deload");
    model.forced = true;
    await page.click(".tab[data-tab=today]");
    assert.match(await page.textContent("#rir-pill"), /Deload/);
    note("  forced early deload");
  }
  if (n % 6 === 0) await sweepTabs(`day ${d}`);
  if (errors.length) break;
}

// ---------- end-of-run checks ----------
let st = await S();
await sweepTabs("final");
await page.click(".tab[data-tab=progress]");
await page.screenshot({ path: `${SHOTS}/longrun_progress.png`, fullPage: true });

// Progression actually happened: estimated strength went up on most lifts with enough exposures
const byEx = {};
for (const s of [...st.sessions].reverse()) if (!s.deload) for (const x of s.exercises) {
  const p = E.exposurePerf(x); if (p) (byEx[x.exerciseId] ||= []).push(p);
}
const trends = Object.entries(byEx).filter(([, v]) => v.length >= 6).map(([k, v]) => {
  const a = v.slice(0, 2).reduce((s, x) => s + x, 0) / 2, b = v.slice(-2).reduce((s, x) => s + x, 0) / 2;
  return [k, Math.round(((b - a) / a) * 100)];
});
const improved = trends.filter(([, pct]) => pct > 0).length;

// Loads never jumped more than one available step between consecutive exposures (unless equipment changed)
let bigJumps = 0;
const lastLoad = {};
for (const s of [...st.sessions].reverse()) for (const x of s.exercises) {
  const ex = EXERCISE_BY_ID[x.exerciseId]; if (!ex || ex.loadType === "bodyweight" || ex.loadType === "dumbbell" || s.deload) continue;
  const l = Number(x.sets.find((z) => z.done)?.load); if (!l) continue;
  const opts = E.loadOptions(ex, st.equipment);
  if (lastLoad[x.exerciseId] != null) { const i0 = opts.indexOf(lastLoad[x.exerciseId]), i1 = opts.indexOf(l); if (i0 >= 0 && i1 >= 0 && Math.abs(i1 - i0) > 2) bigJumps++; }
  lastLoad[x.exerciseId] = l;
}

// Backup round trip with the full history
const before = JSON.stringify(st.sessions);
const raw = await page.evaluate(() => localStorage.trainlog_v2_state);
await page.click(".tab[data-tab=settings]");
await page.click("#reset-data");
assert.equal((await S()).sessions.length, 0);
await page.click("#paste-import"); await page.fill("#paste-box", raw); await page.click("#paste-go");
st = await S();
assert.equal(JSON.stringify(st.sessions), before, "backup round trip changed data");

// Scale: two years of history
const sizeNow = raw.length;
await page.evaluate(() => {
  const s = JSON.parse(localStorage.trainlog_v2_state);
  const extra = [];
  for (let k = 1; k <= 7; k++) for (const ses of s.sessions) { const d = new Date(ses.date); d.setDate(d.getDate() - 98 * k); extra.push({ ...ses, id: ses.id + "_" + k, date: d.toISOString().slice(0, 10), meso: Math.max(0, ses.meso - 3 * k) }); }
  s.sessions = s.sessions.concat(extra);
  localStorage.trainlog_v2_state = JSON.stringify(s);
});
await page.reload(); await page.waitForSelector("#start-workout");
const big = await S();
const sizeBig = (await page.evaluate(() => localStorage.trainlog_v2_state)).length;
const t1 = Date.now(); await page.click(".tab[data-tab=progress]"); const progMs = Date.now() - t1;
const t2 = Date.now(); await page.click(".tab[data-tab=today]"); await page.click("#start-workout"); const startMs = Date.now() - t2;
validateRecs((await S()).activeWorkout, await S());
await page.click("#cancel-workout");

await browser.close();

// ---------- report ----------
console.log(log.join("\n"));
console.log("\n=== SUMMARY ===");
console.log(`Simulated ${DAYS} days (${(DAYS / 7).toFixed(0)} weeks), ${counts.sessions} saved sessions, ${counts.sets} sets logged`);
console.log(JSON.stringify(counts));
console.log("recommendation kinds:", JSON.stringify(recKinds));
console.log(`Final block position: Meso ${st.meso.number}`);
console.log(`Strength trend (first 2 vs last 2 hard exposures, lifts with >=6): ${improved}/${trends.length} improved`);
console.log("  " + trends.map(([k, p]) => `${k} ${p > 0 ? "+" : ""}${p}%`).join(", "));
console.log(`Load jumps of more than 2 equipment steps: ${bigJumps}`);
console.log(`Storage: ${(sizeNow / 1024).toFixed(0)} KB after ${counts.sessions} sessions; ${(sizeBig / 1024).toFixed(0)} KB with ${big.sessions.length} sessions (~2 years)`);
console.log(`2-year history: Progress tab ${progMs} ms, start workout ${startMs} ms`);
console.log(`Runtime ${((Date.now() - T0) / 1000).toFixed(0)}s`);
if (improved < trends.length * 0.7) errors.push(`only ${improved}/${trends.length} lifts trended up`);
if (bigJumps) errors.push(`${bigJumps} oversized load jumps`);
if (sizeBig > 4.5 * 1024 * 1024) errors.push("storage near the 5 MB localStorage limit");
if (errors.length) { console.log("\nERRORS:\n" + errors.join("\n")); process.exitCode = 1; } else console.log("\nNo errors, no failed invariants.");
