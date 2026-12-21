// Randomized stability tests for the training engine.
// Thousands of generated histories / equipment setups / check-ins; every output must stay valid.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../trainlog_v2/js/engine.js";
import { EXERCISES, EXERCISE_BY_ID, DEFAULT_EQUIPMENT, buildDefaultProgram } from "../trainlog_v2/js/data.js";

// Deterministic PRNG so failures are reproducible (seed printed on failure).
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const SEED = Number(process.env.FUZZ_SEED || 20261218);
const R = rng(SEED);
const int = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = (arr) => arr[Math.floor(R() * arr.length)];
const maybe = (p) => R() < p;

function randomEquipment() {
  return {
    dumbbells: pick([[35], [35], [], [15, 25, 35, 50], [5, 10, 15, 20, 25, 30, 35, 40, 45, 50], [35, 35]]),
    plates: pick([[45, 45, 25, 25, 10, 10], [45, 45, 25, 25, 10, 10], [], [2.5, 2.5, 5, 5, 10, 10, 25, 25, 45, 45], [45]]),
    sunny: { enabled: maybe(0.85), holderMax: pick([200, 200, 100, 45]) },
    marcy: { enabled: maybe(0.85), max: pick([150, 150, 200, 50]), step: pick([10, 10, 5, 15, 2.5]) },
    treadmill: true
  };
}

// Messy set values like a real phone log: blanks, strings, zeros, odd numbers.
function messyValue(kind, base) {
  const r = R();
  if (r < 0.05) return "";
  if (r < 0.08) return String(base);
  if (kind === "rir" && r < 0.2) return "";
  return base;
}

function randomHistory(exercise, options, meso) {
  const n = int(0, 14);
  const h = [];
  let load = pick(options.length ? options : [0]);
  for (let i = 0; i < n; i++) {
    const week = int(1, 5);
    const sets = Array.from({ length: int(0, 6) }, () => ({
      load: messyValue("load", maybe(0.1) ? int(0, 400) : load),
      reps: messyValue("reps", maybe(0.05) ? 0 : int(1, 30)),
      rir: messyValue("rir", int(0, 5)),
      done: maybe(0.85)
    }));
    h.push({ meso: Math.max(0, meso - int(0, 2)), week, deload: week === 5 || maybe(0.05), targetRIR: pick([3, 2, 1, 0, null, undefined]),
      setsPlanned: pick([undefined, 1, 2, 3, 4]), joint: pick(["none", "none", "none", "mild", "sharp", undefined]), sets });
    if (maybe(0.3)) load = pick(options.length ? options : [0]);
  }
  return h;
}

const noBadText = (s) => !/NaN|undefined|null|Infinity|\[object/.test(s);

test(`recommend(): 20,000 random cases stay valid (seed ${SEED})`, () => {
  for (let i = 0; i < 20000; i++) {
    const exercise = pick(EXERCISES);
    const equipment = randomEquipment();
    const options = E.loadOptions(exercise, equipment);
    const repMin = int(3, 15), repMax = repMin + int(0, 10);
    const slot = { id: "s", exerciseId: exercise.id, repMin, repMax, sets: [int(1, 3), int(1, 4), int(2, 5), int(2, 6)] };
    const meso = int(1, 6), week = int(1, 5);
    const modifier = pick(["proceed", "proceed", "hold", "reduce", "deload"]);
    const history = randomHistory(exercise, options, meso);
    const ctx = JSON.stringify({ i, exercise: exercise.id, equipment, slot, meso, week, modifier, history });
    let r;
    assert.doesNotThrow(() => { r = E.recommend({ exercise, slot, history, meso, week, modifier, options, deloadIndex: int(0, 5) }); }, ctx);

    // options are always sorted unique non-negative numbers
    assert.ok(options.length >= 1, ctx);
    assert.ok(options.every((o, k) => Number.isFinite(o) && o >= 0 && (k === 0 || o > options[k - 1])), "options " + ctx);

    // sets
    assert.equal(r.sets, E.plannedSets(slot, week, modifier), ctx);
    assert.ok(Number.isInteger(r.sets) && r.sets >= 1, ctx);
    // load: null only for a first exposure with a real choice; otherwise a load the equipment can make
    if (r.load === null) assert.ok(r.kind === "first" || r.kind === "deload", "null load " + ctx);
    else {
      assert.ok(Number.isFinite(r.load) && r.load >= 0, "load " + ctx);
      if (exercise.loadType === "bodyweight") assert.equal(r.load, 0, ctx);
      else assert.ok(options.includes(r.load), `load ${r.load} not in options ${JSON.stringify(options)} ${ctx}`);
    }
    // reps
    assert.ok(Number.isInteger(r.reps) && r.reps >= 1 && r.reps <= E.REP_CAP, `reps ${r.reps} ${ctx}`);
    // effort target
    if (r.deload) assert.equal(r.targetRIR, null, ctx);
    else assert.ok([0, 1, 2, 3].includes(r.targetRIR), ctx);
    // text
    assert.equal(typeof r.note, "string");
    assert.ok(noBadText(r.note), `bad note "${r.note}" ${ctx}`);
  }
});

test("recommend(): fixed-load equipment is never asked to go heavier", () => {
  for (let i = 0; i < 3000; i++) {
    const exercise = pick(EXERCISES.filter((e) => e.loadType === "dumbbell"));
    const options = [35];
    const slot = { repMin: 8, repMax: 12, sets: [2, 3, 3, 4] };
    const r = E.recommend({ exercise, slot, history: randomHistory(exercise, options, 1), meso: 1, week: int(1, 5), options });
    assert.ok(r.load === 35 || r.load === null, `suggested ${r.load} with only 35s`);
    if (r.kind === "up") assert.fail("load up with a single dumbbell size");
  }
});

test("mesoPosition(): 300 random training histories advance week by week without skipping", () => {
  const program = buildDefaultProgram();
  for (let run = 0; run < 300; run++) {
    const sessions = [];
    const meso = { number: 1, forceDeload: false };
    let expectWeek = 1, expectMeso = 1;
    const total = int(1, 80);
    for (let k = 0; k < total; k++) {
      let pos = E.mesoPosition(sessions, meso, program);
      if (pos.newMeso) { meso.number = pos.meso; meso.forceDeload = false; pos = E.mesoPosition(sessions, meso, program); }
      assert.equal(pos.meso, expectMeso, `run ${run} k ${k}`);
      assert.equal(pos.week, expectWeek, `run ${run} k ${k}`);
      assert.ok(pos.week >= 1 && pos.week <= 5);
      const idx = maybe(0.8) ? E.nextDayIndex(program, pos.doneDayIds) : int(0, 4); // sometimes train out of order
      assert.ok(idx >= 0 && idx < program.days.length);
      const day = program.days[idx];
      sessions.push({ meso: pos.meso, week: pos.week, dayId: day.id, date: "2026-01-01" });
      // expected model: a week completes after 5 sessions logged in it; week 5 completes the block
      const inWeek = sessions.filter((s) => s.meso === pos.meso && s.week === pos.week).length;
      if (maybe(0.02) && pos.week < 5) { meso.forceDeload = true; expectWeek = 5; }
      else if (inWeek >= program.days.length) {
        if (pos.week >= 5) { expectMeso++; expectWeek = 1; } else expectWeek = pos.week + 1;
      }
      if (meso.forceDeload && expectWeek === 5) { /* stays in deload until 5 deload sessions */ }
    }
  }
});

test("weightTrend()/rollingAverage(): messy logs never throw or produce NaN", () => {
  for (let i = 0; i < 3000; i++) {
    const n = int(0, 120);
    const entries = [];
    let w = int(150, 260);
    const start = Date.UTC(2026, 0, 1);
    for (let k = 0; k < n; k++) {
      const day = int(0, 200);
      w += (R() - 0.55) * 1.5;
      entries.push({ date: new Date(start + day * 86400000).toISOString().slice(0, 10), weight: maybe(0.03) ? pick(["", "abc", null]) : Math.round(w * 10) / 10 });
    }
    const target = int(140, 240);
    let t;
    assert.doesNotThrow(() => { t = E.weightTrend(entries, target); E.rollingAverage(entries); });
    assert.ok(typeof t.message === "string" && noBadText(t.message));
    for (const k of ["currentAvg", "ratePerWeek", "etaWeeks"]) if (k in t) assert.ok(Number.isFinite(t[k]), `${k}=${t[k]}`);
  }
});

test("recoveryAdvice() and performanceTrend(): partial / odd inputs stay valid", () => {
  const keys = ["sleep", "energy", "soreness", "joints", "motivation"];
  for (let i = 0; i < 5000; i++) {
    const c = {};
    for (const k of keys) if (maybe(0.8)) c[k] = int(1, 5);
    const trend = { declining: maybe(0.3), consecutiveDeclines: int(0, 3) };
    const a = E.recoveryAdvice(c, trend);
    assert.ok(["proceed", "hold", "reduce", "deload"].includes(a.action), JSON.stringify(c));
    if (c.joints === 1) assert.ok(a.action !== "proceed" && a.painWarning);
  }
  for (let i = 0; i < 1000; i++) {
    const sessions = Array.from({ length: int(0, 10) }, () => ({ deload: maybe(0.2), exercises: Array.from({ length: int(0, 6) }, () => ({ exerciseId: pick(["a", "b", "c"]), targetRIR: pick([0, 1, 2, 3, undefined]), sets: Array.from({ length: int(0, 4) }, () => ({ load: messyValue("load", int(0, 200)), reps: messyValue("reps", int(0, 20)), rir: messyValue("rir", int(0, 5)), done: maybe(0.8) })) })) }));
    const t = E.performanceTrend(sessions);
    assert.ok(typeof t.declining === "boolean" && Number.isInteger(t.consecutiveDeclines));
  }
});

test("substitutes(): always same pattern, owned equipment, never the current exercise", () => {
  for (let i = 0; i < 2000; i++) {
    const cur = pick(EXERCISES); const eq = randomEquipment();
    const dis = EXERCISES.filter(() => maybe(0.1)).map((e) => e.id);
    for (const s of E.substitutes(EXERCISES, cur, eq, dis)) {
      assert.equal(s.pattern, cur.pattern); assert.notEqual(s.id, cur.id);
      assert.ok(E.hasEquipment(s, eq)); assert.ok(!dis.includes(s.id));
    }
  }
  // with the user's real equipment, every program slot has at least one alternative
  const p = buildDefaultProgram();
  for (const d of p.days) for (const sl of d.slots) assert.ok(E.substitutes(EXERCISES, EXERCISE_BY_ID[sl.exerciseId], DEFAULT_EQUIPMENT).length >= 1, sl.exerciseId);
});
