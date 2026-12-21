import { test } from "node:test";
import assert from "node:assert/strict";
import * as E from "../trainlog_v2/js/engine.js";
import { EXERCISE_BY_ID, EXERCISES, DEFAULT_EQUIPMENT, buildDefaultProgram } from "../trainlog_v2/js/data.js";

const eq = DEFAULT_EQUIPMENT;
const ex = (id) => EXERCISE_BY_ID[id];
const slot = (o = {}) => ({ id: "s", exerciseId: "x", repMin: 8, repMax: 12, sets: [2, 3, 3, 4], ...o });
const exp = (load, reps, o = {}) => ({ meso: 1, week: 1, deload: false, targetRIR: 3, setsPlanned: reps.length,
  sets: reps.map((r) => ({ load, reps: r, rir: o.rir ?? 3, done: true })), ...o });

test("program only uses equipment the user owns", () => {
  const p = buildDefaultProgram();
  assert.equal(p.days.length, 5);
  for (const d of p.days) for (const s of d.slots) {
    const e = ex(s.exerciseId);
    assert.ok(e, s.exerciseId);
    assert.ok(E.hasEquipment(e, eq), `${e.id} needs missing equipment`);
  }
});

test("every major muscle is trained at least twice a week", () => {
  const p = buildDefaultProgram();
  const freq = {};
  for (const d of p.days) {
    const hit = new Set(d.slots.flatMap((s) => ex(s.exerciseId).primary));
    for (const m of hit) freq[m] = (freq[m] || 0) + 1;
  }
  for (const m of ["chest", "back", "side_delts", "quads", "hamstrings", "triceps", "biceps", "calves", "abs"]) {
    assert.ok(freq[m] >= 2, `${m} trained ${freq[m] || 0}x`);
  }
});

test("load options reflect real equipment", () => {
  assert.deepEqual(E.loadOptions(ex("db_row"), eq), [35]);
  const sunny = E.loadOptions(ex("sunny_chest_press"), eq);
  assert.equal(sunny[0], 0);
  assert.equal(sunny.at(-1), 160);
  assert.ok(sunny.includes(10) && sunny.includes(35) && sunny.includes(135));
  assert.ok(!sunny.includes(5) && !sunny.includes(15));
  const stack = E.loadOptions(ex("marcy_pulldown"), eq);
  assert.equal(stack[0], 10); assert.equal(stack.at(-1), 150); assert.equal(stack.length, 15);
  const hip = E.loadOptions(ex("plate_hip_thrust"), eq);
  assert.ok(hip.includes(230)); // 160 plates + 70 dumbbells
  assert.deepEqual(E.loadOptions(ex("pushup"), eq), [0]);
});

test("mesocycle RIR and set targets", () => {
  assert.deepEqual([1, 2, 3, 4].map((w) => E.rirTarget(w, true)), [3, 2, 2, 1]);
  assert.deepEqual([1, 2, 3, 4].map((w) => E.rirTarget(w, false)), [3, 2, 1, 0]);
  assert.equal(E.rirTarget(5, true), null);
  const s = slot();
  assert.deepEqual([1, 2, 3, 4, 5].map((w) => E.plannedSets(s, w)), [2, 3, 3, 4, 2]);
  assert.equal(E.plannedSets(s, 4, "hold"), 3);
  assert.equal(E.plannedSets(s, 4, "reduce"), 2);
  assert.equal(E.plannedSets(s, 2, "deload"), 2);
});

test("first exposure asks for a starting load (or fixes it when only one option)", () => {
  const r = E.recommend({ exercise: ex("sunny_chest_press"), slot: slot({ repMin: 6, repMax: 10 }), history: [], meso: 1, week: 1, options: E.loadOptions(ex("sunny_chest_press"), eq) });
  assert.equal(r.load, null); assert.equal(r.kind, "first"); assert.equal(r.targetRIR, 3);
  const d = E.recommend({ exercise: ex("db_row"), slot: slot(), history: [], meso: 1, week: 1, options: [35] });
  assert.equal(d.load, 35);
});

test("rep-first: in range -> same load, more reps (and follows the RIR drop)", () => {
  const opts = E.loadOptions(ex("marcy_pulldown"), eq);
  const r = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: [exp(80, [9, 8])], meso: 1, week: 2, options: opts });
  assert.equal(r.load, 80);
  assert.equal(r.reps, 10); // 9 reps @3 RIR -> 10 reps @2 RIR
  assert.equal(r.sets, 3);
});

test("top of range at target RIR -> next available load if it keeps reps in range", () => {
  const opts = E.loadOptions(ex("marcy_pulldown"), eq);
  const r = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: [exp(120, [12, 12, 12], { week: 2, targetRIR: 2, rir: 2 })], meso: 1, week: 3, options: opts });
  assert.equal(r.kind, "up"); assert.equal(r.load, 130);
  assert.ok(r.reps >= 8 && r.reps <= 12);
});

test("jump too big -> progress reps first", () => {
  // Sunny: 10 lb holder load -> next is 20 (+100%)
  const opts = E.loadOptions(ex("sunny_fly"), eq);
  const r = E.recommend({ exercise: ex("sunny_fly"), slot: slot({ repMin: 10, repMax: 15 }), history: [exp(10, [15, 15], { week: 2, targetRIR: 2, rir: 2 })], meso: 1, week: 3, options: opts });
  assert.equal(r.load, 10); assert.equal(r.kind, "reps");
  assert.match(r.note, /too big a jump/);
});

test("fixed 35 lb dumbbells: never suggests a weight the user doesn't own", () => {
  const r = E.recommend({ exercise: ex("db_row"), slot: slot({ repMin: 10, repMax: 15 }), history: [exp(35, [16, 15], { week: 2, targetRIR: 2, rir: 2 })], meso: 1, week: 3, options: [35] });
  assert.equal(r.load, 35);
  assert.ok(r.reps > 16);
  const v = E.recommend({ exercise: ex("db_row"), slot: slot({ repMin: 10, repMax: 15 }), history: [exp(35, [22, 20], { week: 2, targetRIR: 2, rir: 2 })], meso: 1, week: 3, options: [35] });
  assert.match(v.note, /harder variation|3-second/);
});

test("too heavy (<=5 reps) -> drop to the next lower option", () => {
  const opts = E.loadOptions(ex("marcy_pulldown"), eq);
  const r = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: [exp(120, [5, 4])], meso: 1, week: 2, options: opts });
  assert.equal(r.kind, "down"); assert.equal(r.load, 110);
});

test("deload: half the sets, half the week-1 reps, lighter later in the week", () => {
  const opts = E.loadOptions(ex("marcy_pulldown"), eq);
  const h = [exp(90, [11, 10, 9, 8], { week: 4, targetRIR: 1, rir: 1 }), exp(80, [10, 9], { week: 1 })];
  const r = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: h, meso: 1, week: 5, options: opts });
  assert.equal(r.sets, 2); assert.equal(r.load, 80); assert.equal(r.reps, 4); assert.equal(r.targetRIR, null);
  const late = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: h, meso: 1, week: 5, options: opts, deloadIndex: 3 });
  assert.equal(late.load, 40);
});

test("new mesocycle starts with more reps in reserve", () => {
  const opts = E.loadOptions(ex("marcy_pulldown"), eq);
  const h = [exp(90, [11, 10, 9], { week: 4, targetRIR: 1, rir: 1 })];
  const r = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: h, meso: 2, week: 1, options: opts });
  assert.equal(r.load, 90); assert.equal(r.reps, 9); assert.equal(r.targetRIR, 3);
});

test("sharp pain flags the exercise", () => {
  const r = E.recommend({ exercise: ex("marcy_pulldown"), slot: slot(), history: [{ ...exp(80, [10, 10]), joint: "sharp" }], meso: 1, week: 2, options: E.loadOptions(ex("marcy_pulldown"), eq) });
  assert.equal(r.painFlag, true); assert.match(r.note, /Sharp pain/);
});

test("mesocycle position advances by completed sessions, not the calendar", () => {
  const p = buildDefaultProgram();
  const mk = (week, dayId, meso = 1) => ({ meso, week, dayId });
  assert.equal(E.mesoPosition([], { number: 1 }, p).week, 1);
  const partial = [mk(1, "d1"), mk(1, "d2")];
  const pos = E.mesoPosition(partial, { number: 1 }, p);
  assert.equal(pos.week, 1); assert.deepEqual(pos.doneDayIds, ["d1", "d2"]);
  assert.equal(E.nextDayIndex(p, pos.doneDayIds), 2);
  const fullWeek = ["d1", "d2", "d3", "d4", "d5"].map((d) => mk(1, d));
  assert.equal(E.mesoPosition(fullWeek, { number: 1 }, p).week, 2);
  const deloadDone = ["d1", "d2", "d3", "d4", "d5"].map((d) => mk(5, d));
  const nm = E.mesoPosition(deloadDone, { number: 1 }, p);
  assert.equal(nm.newMeso, true); assert.equal(nm.meso, 2); assert.equal(nm.week, 1);
  assert.equal(E.mesoPosition(partial, { number: 1, forceDeload: true }, p).week, 5);
});

test("recovery check-in maps to proceed / hold / reduce / deload / pain warning", () => {
  const good = { sleep: 4, energy: 4, soreness: 4, joints: 5, motivation: 4 };
  assert.equal(E.recoveryAdvice(good).action, "proceed");
  assert.equal(E.recoveryAdvice({ ...good, soreness: 2 }).action, "hold");
  assert.equal(E.recoveryAdvice({ sleep: 2, energy: 3, soreness: 2, joints: 4, motivation: 3 }).action, "reduce");
  assert.equal(E.recoveryAdvice({ sleep: 1, energy: 2, soreness: 2, joints: 3, motivation: 2 }).action, "deload");
  assert.equal(E.recoveryAdvice(good, { declining: true, consecutiveDeclines: 2 }).action, "hold");
  assert.equal(E.recoveryAdvice({ ...good, motivation: 2 }, { declining: true, consecutiveDeclines: 2 }).action, "deload");
  const pain = E.recoveryAdvice({ ...good, joints: 1 });
  assert.ok(pain.painWarning); assert.equal(pain.action, "reduce");
});

test("performance trend detects repeated declines", () => {
  const s = (load, reps) => ({ deload: false, exercises: [{ exerciseId: "a", targetRIR: 2, sets: [{ load, reps, rir: 2, done: true }] }] });
  const t = E.performanceTrend([s(80, 6), s(80, 8), s(80, 10), s(80, 10)]);
  assert.equal(t.declining, true); assert.equal(t.consecutiveDeclines, 2);
  assert.equal(E.performanceTrend([s(80, 11), s(80, 10)]).declining, false);
});

test("bodyweight trend uses rolling averages and the 1-2 lb/week guideline", () => {
  const entries = [];
  for (let i = 0; i < 15; i++) {
    const d = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    entries.push({ date: d, weight: 205 - i * 0.2 + (i % 2 ? 0.8 : -0.8) }); // ~1.4 lb/wk with daily noise
  }
  const t = E.weightTrend(entries, 185);
  assert.equal(t.status, "on-track");
  assert.ok(t.ratePerWeek < -1 && t.ratePerWeek > -2, String(t.ratePerWeek));
  assert.ok(t.etaWeeks > 5);
  assert.equal(E.weightTrend(entries.slice(0, 3), 185).status, "collecting");
});

test("substitutes stay within the movement pattern and owned equipment", () => {
  const subs = E.substitutes(EXERCISES, ex("cable_lateral"), eq);
  assert.ok(subs.length >= 2);
  assert.ok(subs.every((e) => e.pattern === "side_delts"));
  const noMarcy = { ...eq, marcy: { enabled: false } };
  assert.ok(E.substitutes(EXERCISES, ex("marcy_pulldown"), noMarcy).every((e) => !e.requires.includes("marcy")));
  assert.ok(!E.substitutes(EXERCISES, ex("cable_lateral"), eq, ["db_lateral"]).some((e) => e.id === "db_lateral"));
});

test("fixed load that is far too light: capped at 30 reps and names a harder variation", () => {
  const r = E.recommend({ exercise: ex("db_rdl"), slot: slot(), history: [exp(35, [34, 31], { week: 2, targetRIR: 2, rir: 2 })], meso: 1, week: 3, options: [35] });
  assert.equal(r.reps, 30); assert.equal(r.kind, "too-light"); assert.equal(r.swapTo, "db_sl_rdl");
  assert.match(r.note, /Single-Leg Dumbbell RDL/);
});
