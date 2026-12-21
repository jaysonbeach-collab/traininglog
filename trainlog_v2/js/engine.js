// TrainLog engine: pure functions (no DOM, no storage) so they can be unit-tested.
// Implements the RP rules described in the handoff:
//  - 4 progressively harder weeks + deload (week 5)
//  - RIR targets that fall across the block (3 -> 2 -> 1-2 -> 0-1)
//  - sets that start near MEV and rise, gated by recovery check-ins
//  - rep-first progression that respects real equipment increments
//  - deload = about half the sets, half the Week-1 reps, lighter loads later in the week

export const BLOCK_WEEKS = 5;
// RP: sets of roughly 5-30 reps all stimulate growth near failure; past ~30 the load is simply too light.
export const REP_CAP = 30;

// ---------- Mesocycle targets ----------
export function rirTarget(week, compound) {
  if (week >= BLOCK_WEEKS) return null;
  if (week <= 1) return 3;
  if (week === 2) return 2;
  if (week === 3) return compound ? 2 : 1;
  return compound ? 1 : 0;
}

export function rirLabel(week) {
  return ["3 RIR", "2 RIR", "1–2 RIR", "0–1 RIR", "Deload"][Math.min(week, BLOCK_WEEKS) - 1];
}

export const WEEK_GUIDE = [
  "Week 1: baseline volume, stop ~3 reps short of failure.",
  "Week 2: add reps/load and a set where recovery allows, ~2 RIR.",
  "Week 3: keep progressing, ~1–2 RIR.",
  "Week 4: hardest week — compounds ~1 RIR, isolations 0–1 RIR. Never sacrifice technique.",
  "Week 5: deload — about half the sets, half your Week-1 reps, lighter loads."
];

// modifier comes from the recovery check-in: proceed | hold | reduce | deload
export function plannedSets(slot, week, modifier = "proceed") {
  const w4 = slot.sets[3] ?? slot.sets[slot.sets.length - 1];
  if (week >= BLOCK_WEEKS || modifier === "deload") return Math.max(1, Math.ceil(w4 / 2));
  const planned = slot.sets[week - 1];
  const prev = week > 1 ? slot.sets[week - 2] : planned;
  if (modifier === "hold") return Math.min(planned, prev);
  if (modifier === "reduce") return Math.max(1, Math.min(planned, prev) - 1);
  return planned;
}

// ---------- Equipment-aware loads ----------
export function subsetSums(items, max = Infinity) {
  let sums = new Set([0]);
  for (const it of items) {
    const next = new Set(sums);
    for (const s of sums) if (s + it <= max) next.add(s + it);
    sums = next;
  }
  return [...sums].sort((a, b) => a - b);
}

export function loadOptions(exercise, equipment) {
  const eq = equipment || {};
  const plates = (eq.plates || []).filter((x) => x > 0);
  const dbs = [...new Set((eq.dumbbells || []).filter((x) => x > 0))].sort((a, b) => a - b);
  switch (exercise.loadType) {
    case "sunny":
      return subsetSums(plates, eq.sunny?.holderMax ?? 200);
    case "stack": {
      const step = eq.marcy?.step || 10, max = eq.marcy?.max || 150;
      const out = [];
      for (let w = step; w <= max + 1e-9; w += step) out.push(Math.round(w * 10) / 10);
      return out;
    }
    case "dumbbell":
      return dbs.length ? dbs : [0];
    case "plates": {
      // Loose plates, optionally with a dumbbell or two stacked on top
      const dbCombos = [0];
      for (const d of dbs) { dbCombos.push(d, d * 2); }
      const out = new Set();
      for (const p of subsetSums(plates)) for (const d of dbCombos) out.add(p + d);
      return [...out].sort((a, b) => a - b);
    }
    default:
      return [0];
  }
}

export function nextUp(options, load) {
  return options.find((o) => o > load + 1e-9) ?? null;
}
export function nextDown(options, load) {
  for (let i = options.length - 1; i >= 0; i--) if (options[i] < load - 1e-9) return options[i];
  return null;
}
export function snapDown(options, value) {
  let best = options[0];
  for (const o of options) if (o <= value + 1e-9) best = o;
  return best;
}

// ---------- Strength estimates ----------
// Epley with reps-in-reserve folded in (reps + RIR = reps to failure).
export function e1rm(load, reps, rir = 0) {
  if (!load || !reps) return 0;
  return load * (1 + (reps + (Number.isFinite(rir) ? rir : 0)) / 30);
}
export function predictReps(oneRm, load, rir) {
  if (!load) return 0;
  return Math.floor(30 * (oneRm / load - 1) - rir);
}

const doneSets = (exp) => (exp?.sets || []).filter((s) => s.done && Number(s.reps) > 0);

export function exposurePerf(exp) {
  const ds = doneSets(exp);
  if (!ds.length) return null;
  const rirFallback = exp.targetRIR ?? 2;
  const best = Math.max(...ds.map((s) => e1rm(Number(s.load), Number(s.reps), num(s.rir, rirFallback))));
  if (best > 0) return best;
  // bodyweight / unloaded: reps to failure on the first set
  return Number(ds[0].reps) + num(ds[0].rir, rirFallback);
}

function num(v, fallback) {
  const n = typeof v === "string" && v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// ---------- Progression ----------
/**
 * Recommend the next exposure of one exercise slot.
 * history: past exposures of this exercise, most recent first:
 *   { meso, week, deload, targetRIR, setsPlanned, joint, sets: [{load, reps, rir, done}] }
 */
export function recommend({ exercise, slot, history = [], meso, week, modifier = "proceed", options = [0], deloadIndex = 0 }) {
  const deload = week >= BLOCK_WEEKS || modifier === "deload";
  const sets = plannedSets(slot, week, modifier);
  const targetRIR = deload ? null : rirTarget(week, exercise.compound);
  const notes = [];
  const last = history.find((h) => doneSets(h).length);
  const painFlag = history[0]?.joint === "sharp" || last?.joint === "sharp";
  if (painFlag) notes.push("Sharp pain was logged last time. Swap this exercise (tap Swap) and stop if it hurts again; get it checked if it persists.");

  const lastHard = history.find((h) => !h.deload && doneSets(h).length);
  const fixed = options.length <= 1;
  const bw = exercise.loadType === "bodyweight";
  const result = (o) => ({ sets, targetRIR, deload, painFlag, ...o, ...(bw ? { load: 0 } : {}),
    reps: Number.isFinite(o.reps) ? Math.min(REP_CAP, Math.max(1, Math.round(o.reps))) : o.reps,
    note: [...notes, o.note].filter(Boolean).join(" ") });
  const harder = exercise.harderName ? `Swap to ${exercise.harderName}` : "Swap to a harder variation";

  if (deload) {
    const base = history.find((h) => h.meso === meso && h.week === 1 && !h.deload && doneSets(h).length) || lastHard;
    if (!base) return result({ load: fixed ? options[0] : null, reps: Math.max(1, Math.floor(slot.repMin / 2)), kind: "deload", note: "Deload: light weight, half your usual reps, very easy effort." });
    const ds = doneSets(base);
    const avgReps = ds.reduce((a, s) => a + Number(s.reps), 0) / ds.length;
    const rawBase = Number(ds[0].load) || 0;
    const baseLoad = exercise.loadType === "bodyweight" || options.includes(rawBase) ? rawBase : snapDown(options, rawBase);
    const late = deloadIndex >= 2;
    const load = fixed || !baseLoad ? baseLoad : late ? snapDown(options, baseLoad * 0.5) : baseLoad;
    return result({ load, reps: Math.max(1, Math.floor(avgReps / 2)), kind: "deload",
      note: late ? "Deload (second half): about half your Week-1 load and reps." : "Deload: your Week-1 load for half your Week-1 reps. It should feel easy." });
  }

  if (!lastHard) {
    const mid = Math.round((slot.repMin + slot.repMax) / 2);
    return result({ load: fixed ? options[0] : null, reps: mid, kind: "first",
      note: fixed
        ? `First time: do as many good reps as you can while stopping ${targetRIR} short of failure.`
        : `First time: choose a load you could lift about ${mid + targetRIR} times, do ${mid}, and log it. The app adjusts from there.` });
  }

  const ds = doneSets(lastHard);
  const loggedLoad = bw ? 0 : Number(ds[0].load) || 0;
  const firstReps = Number(ds[0].reps);
  const lastTarget = Number.isFinite(lastHard.targetRIR) ? lastHard.targetRIR : 2;
  const firstRIR = num(ds[0].rir, lastTarget);
  const newMeso = lastHard.meso !== meso;
  const best = bw ? 0 : Math.max(...ds.map((s) => e1rm(Number(s.load), Number(s.reps), num(s.rir, lastTarget))));

  // Last load can't be made with the current equipment (typed by hand, or equipment changed): snap to what exists.
  if (exercise.loadType !== "bodyweight" && !options.includes(loggedLoad)) {
    const snapped = snapDown(options, loggedLoad);
    const est = best > 0 && snapped > 0 ? predictReps(best, snapped, targetRIR) : NaN;
    const r = Number.isFinite(est) ? clamp(est, 1, REP_CAP) : Math.round((slot.repMin + slot.repMax) / 2);
    return result({ load: snapped, reps: r, kind: "adjust",
      note: `${loggedLoad} isn't a load your equipment can make. Using ${snapped}; aim for about ${r} reps.` });
  }
  const load = loggedLoad;

  // Reps available at the same load with next session's RIR, assuming no change in strength.
  const repsCap = firstReps + (firstRIR - targetRIR);
  const sameEffort = targetRIR === lastTarget && !newMeso;
  // Same effort target -> try to beat last time by a rep; otherwise follow the RIR change.
  let target = Math.min(firstReps + 3, sameEffort ? Math.max(repsCap, firstReps + 1) : repsCap);
  if (newMeso) notes.push("New mesocycle: same load, more reps in reserve.");

  const up = nextUp(options, load);
  const down = nextDown(options, load);
  const allAtTop = ds.every((s) => Number(s.reps) >= slot.repMax) && ds.length >= Math.ceil(0.8 * (lastHard.setsPlanned || ds.length));

  // Too heavy (RP: first sets at 5 reps or fewer -> drop the weight)
  if ((firstReps <= 5 || target < slot.repMin - 1) && down !== null && load > 0) {
    const r = best ? clamp(predictReps(best, down, targetRIR), slot.repMin, slot.repMax) : slot.repMin;
    return result({ load: down, reps: r, kind: "down", note: `Too heavy last time (${firstReps} reps). Drop to ${down} and aim for ${r}.` });
  }

  if ((allAtTop || target > slot.repMax || firstReps >= 20) && load > 0 && up !== null) {
    const pred = predictReps(best, up, targetRIR);
    if (pred >= slot.repMin) {
      const r = Math.min(pred, slot.repMax);
      return result({ load: up, reps: r, kind: "up", note: `Top of the rep range reached. Go up to ${up} (+${round1(up - load)}) and aim for ${r}.` });
    }
    return result({ load, reps: target, kind: "reps",
      note: `The next load step (+${round1(up - load)}) is too big a jump right now. Beat your reps at ${load} first${firstReps >= slot.repMax + 5 ? ", or use a slow 3-second lowering" : ""}.` });
  }

  if (target > slot.repMax && (fixed || up === null || load === 0)) {
    if (firstReps >= REP_CAP - 5 || target >= REP_CAP) {
      return result({ load, reps: REP_CAP, kind: "too-light", swapTo: exercise.harderId || null,
        note: `This load is too light to keep building muscle (${firstReps} reps). ${harder} (tap Swap), or slow each rep to a 3-second lowering with a pause. Targets stop at ${REP_CAP} reps.` });
    }
    const variant = firstReps >= slot.repMax + 5;
    return result({ load, reps: target, kind: "reps",
      note: variant
        ? `This load is getting light (${firstReps} reps). Use a slow 3-second lowering and a pause, or ${harder.charAt(0).toLowerCase() + harder.slice(1)} soon.`
        : `No heavier option available. Progress with reps (aim for ${target}).` });
  }

  return result({ load, reps: Math.max(1, target), kind: newMeso ? "reset" : "reps", note: newMeso ? "" : `Same load, aim for ${Math.max(1, target)} reps on your first set.` });
}

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const round1 = (n) => Math.round(n * 10) / 10;

// ---------- Mesocycle position ----------
export function mesoPosition(sessions, mesoState, program) {
  const days = program.days.length;
  const num = mesoState.number;
  const inMeso = sessions.filter((s) => s.meso === num);
  if (!inMeso.length) {
    const week = mesoState.forceDeload ? BLOCK_WEEKS : 1;
    return { meso: num, week, doneDayIds: [], newMeso: false, sessionsLeftInBlock: days * (BLOCK_WEEKS - week + 1) };
  }
  const lastWeek = Math.max(...inMeso.map((s) => s.week));
  const doneThisWeek = inMeso.filter((s) => s.week === lastWeek);
  if (mesoState.forceDeload && lastWeek < BLOCK_WEEKS) {
    return { meso: num, week: BLOCK_WEEKS, doneDayIds: [], newMeso: false, sessionsLeftInBlock: days };
  }
  if (doneThisWeek.length >= days) {
    if (lastWeek >= BLOCK_WEEKS) return { meso: num + 1, week: 1, doneDayIds: [], newMeso: true, sessionsLeftInBlock: days * BLOCK_WEEKS };
    return { meso: num, week: lastWeek + 1, doneDayIds: [], newMeso: false, sessionsLeftInBlock: days * (BLOCK_WEEKS - lastWeek) };
  }
  return { meso: num, week: lastWeek, doneDayIds: doneThisWeek.map((s) => s.dayId), newMeso: false,
    sessionsLeftInBlock: days * (BLOCK_WEEKS - lastWeek) + (days - doneThisWeek.length) };
}

// Next program day: first day not yet done this training week (RP FAQ: a missed day is pushed, not skipped).
export function nextDayIndex(program, doneDayIds) {
  const i = program.days.findIndex((d) => !doneDayIds.includes(d.id));
  return i === -1 ? 0 : i;
}

// ---------- Recovery ----------
// checkin: values 1 (worst) .. 5 (best): sleep, energy, soreness (5 = none), joints (5 = no pain, 1 = sharp pain), motivation
export function performanceTrend(sessions) {
  // sessions most recent first; compare each exercise with its previous exposure
  const hard = sessions.filter((s) => !s.deload);
  const fractions = [];
  for (let i = 0; i < Math.min(3, hard.length); i++) {
    const s = hard[i];
    let declined = 0, compared = 0;
    for (const ex of s.exercises || []) {
      const prev = findPrevExposure(hard, i, ex.exerciseId);
      const a = exposurePerf(ex), b = prev && exposurePerf(prev);
      if (a == null || b == null) continue;
      compared++;
      if (a < b * 0.97) declined++;
    }
    fractions.push(compared ? declined / compared : 0);
  }
  let consecutive = 0;
  for (const f of fractions) { if (f >= 0.5) consecutive++; else break; }
  return { declining: (fractions[0] ?? 0) >= 0.5, consecutiveDeclines: consecutive, recentFraction: fractions[0] ?? 0 };
}

function findPrevExposure(sessionsDesc, idx, exerciseId) {
  for (let j = idx + 1; j < sessionsDesc.length; j++) {
    const ex = (sessionsDesc[j].exercises || []).find((e) => e.exerciseId === exerciseId);
    if (ex) return { ...ex, targetRIR: ex.targetRIR };
  }
  return null;
}

export const ACTIONS = {
  proceed: { label: "Proceed", text: "Recovery looks good. Train as planned." },
  hold: { label: "Hold volume", text: "Recovery is so-so. Keep last week's set count today (no added sets)." },
  reduce: { label: "Reduce volume", text: "Recovery is poor. One set fewer per exercise today; keep the effort targets." },
  deload: { label: "Deload", text: "Several warning signs. Do a deload session (half sets, light loads). Consider starting the deload week early." },
  swap: { label: "Swap painful exercises", text: "Sharp joint pain: skip or swap any exercise that provokes it. Pain is a stop signal, not a progression challenge. Get it checked by a qualified professional if it persists." }
};

export function recoveryAdvice(checkin, trend = { declining: false, consecutiveDeclines: 0 }) {
  const keys = ["sleep", "energy", "soreness", "joints", "motivation"];
  const vals = keys.map((k) => Number(checkin?.[k])).filter(Number.isFinite);
  if (!vals.length) return { action: "proceed", reasons: [] };
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const reasons = [];
  const c = checkin;
  if (c.joints <= 1) reasons.push("sharp joint pain");
  if (trend.consecutiveDeclines >= 2) reasons.push("performance dropped two sessions in a row");
  else if (trend.declining) reasons.push("performance dipped last session");
  if (c.soreness <= 2) reasons.push("still sore");
  if (c.sleep <= 2) reasons.push("poor sleep");
  if (c.motivation <= 2) reasons.push("low motivation");

  let action = "proceed";
  if (avg <= 2 || (trend.consecutiveDeclines >= 2 && (c.soreness <= 2 || c.motivation <= 2 || c.energy <= 2))) action = "deload";
  else if (avg <= 2.75 || c.soreness <= 1 || c.joints === 2 || (c.soreness <= 2 && c.sleep <= 2)) action = "reduce";
  else if (avg <= 3.4 || c.soreness === 2 || trend.declining) action = "hold";
  if (c.joints <= 1 && (action === "proceed" || action === "hold")) action = "reduce";
  const out = { action, avg: Math.round(avg * 10) / 10, reasons };
  if (c.joints <= 1) out.painWarning = ACTIONS.swap.text;
  return out;
}

// ---------- Bodyweight trend ----------
export function rollingAverage(entries, windowDays = 7) {
  const sorted = [...entries].filter((e) => Number.isFinite(Number(e.weight))).sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((e) => {
    const end = toDay(e.date);
    const win = sorted.filter((x) => { const d = toDay(x.date); return d <= end && d > end - windowDays; });
    return { date: e.date, weight: Number(e.weight), avg: win.reduce((a, x) => a + Number(x.weight), 0) / win.length };
  });
}

function toDay(iso) { return Math.round(new Date(iso + "T00:00:00Z").getTime() / 86400000); }

// Renaissance Diet guideline used for feedback: lose about 1-2 lb per week.
export function weightTrend(entries, targetWeight) {
  const ra = rollingAverage(entries);
  if (!ra.length) return { status: "none", message: "Log your weight most mornings. The app watches the 7-day average, not single days." };
  const latest = ra[ra.length - 1];
  const out = { currentAvg: round1(latest.avg), latest: latest.weight };
  const ref = [...ra].reverse().find((e) => toDay(e.date) <= toDay(latest.date) - 7);
  if (!ref || ra.length < 4) return { ...out, status: "collecting", message: "Keep logging. A weekly rate appears after about 8 days of entries." };
  const span = (toDay(latest.date) - toDay(ref.date)) / 7;
  const rate = (latest.avg - ref.avg) / span; // lb per week, negative = losing
  out.ratePerWeek = round1(rate);
  const toGo = latest.avg - targetWeight;
  if (rate < 0 && toGo > 0) out.etaWeeks = Math.ceil(toGo / -rate);
  const loss = -rate;
  if (toGo <= 0) { out.status = "goal"; out.message = "You're at or below your target. Consider a maintenance phase (RP: alternate fat-loss and maintenance phases)."; }
  else if (loss < 0.5) { out.status = "slow"; out.message = "Losing slower than the 1–2 lb/week guideline. Consider a small cut (about 100–250 kcal/day) or more daily steps. General guidance, not medical advice."; }
  else if (loss < 1) { out.status = "slightly-slow"; out.message = "A little under 1 lb/week. Fine if training is going well; tighten adherence if it stalls."; }
  else if (loss <= 2) { out.status = "on-track"; out.message = "On track: 1–2 lb/week preserves muscle while losing fat."; }
  else { out.status = "fast"; out.message = "Faster than 2 lb/week raises the risk of muscle loss. Consider eating a little more. General guidance, not medical advice."; }
  return out;
}

// ---------- Weekly volume ----------
export function setsPerMuscle(sessions, exerciseById, fromISO, toISO) {
  const counts = {};
  for (const s of sessions) {
    if (s.date < fromISO || s.date > toISO) continue;
    for (const ex of s.exercises || []) {
      const def = exerciseById[ex.exerciseId];
      const muscles = def ? def.primary : ex.muscles || [];
      const n = doneSets(ex).length;
      for (const m of muscles) counts[m] = (counts[m] || 0) + n;
    }
  }
  return counts;
}

export function plannedSetsPerMuscle(program, exerciseById, week) {
  const counts = {};
  for (const d of program.days) for (const sl of d.slots) {
    const def = exerciseById[sl.exerciseId];
    if (!def) continue;
    for (const m of def.primary) counts[m] = (counts[m] || 0) + plannedSets(sl, week);
  }
  return counts;
}

// ---------- Substitutions ----------
export function hasEquipment(exercise, equipment) {
  return exercise.requires.every((r) => {
    if (r === "sunny") return !!equipment.sunny?.enabled && (equipment.plates || []).length > 0;
    if (r === "marcy") return !!equipment.marcy?.enabled;
    if (r === "dumbbells") return (equipment.dumbbells || []).length > 0;
    if (r === "plates") return (equipment.plates || []).length > 0 || (equipment.dumbbells || []).length > 0;
    return true;
  });
}

export function substitutes(exercises, current, equipment, disliked = []) {
  return exercises.filter((e) => e.pattern === current.pattern && e.id !== current.id && hasEquipment(e, equipment) && !disliked.includes(e.id));
}
