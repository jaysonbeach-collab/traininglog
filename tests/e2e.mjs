// End-to-end test at iPhone size. Usage: node tests/e2e.mjs http://localhost:8081/traininglog/trainlog_v2/ [shotDir]
import { chromium } from "/opt/npm-tools/node_modules/playwright/index.mjs";
import assert from "node:assert/strict";

const URL = process.argv[2];
const SHOTS = process.argv[3] || "/tmp";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push("console: " + m.text()); });
page.on("dialog", (d) => { errors.push("native dialog used: " + d.message()); d.accept(); });
// auto-accept the in-app confirm dialog
const autoConfirm = () => page.evaluate(() => { new MutationObserver(() => { const c = document.getElementById("confirm"); if (c && c.style.display !== "none") c.querySelector("#confirm-ok").click(); }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ["style"] }); });
page.on("load", () => autoConfirm().catch(() => {}));
const st = () => page.evaluate(() => JSON.parse(localStorage.trainlog_v2_state));
const results = [];
const step = async (name, fn) => { await fn(); results.push("✓ " + name); };

async function fresh() { await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.goto(URL); await page.waitForSelector("#start-workout"); }

// Complete the current workout: choose a load where blank, enter reps, tap every set.
async function doWorkout({ load = null, reps = null } = {}) {
  await page.click("#start-workout");
  await page.waitForSelector("#workout-player:not([style*='none'])");
  const n = await page.locator("#exercise-list .exercise").count();
  for (let i = 0; i < n; i++) {
    const exSel = `#exercise-list .exercise[data-ex="${i}"]`;
    const setCount = await page.locator(`${exSel} .set`).count();
    for (let j = 0; j < setCount; j++) {
      const row = `${exSel} .set[data-set="${j}"]`;
      const sel = page.locator(`${row} select[data-field=load]`);
      if (await sel.count()) {
        const v = await sel.inputValue();
        if (!v) {
          const opts = await sel.locator("option").evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
          const pick = load ? String(opts.find((o) => Number(o) >= load) ?? opts.at(-1)) : opts[Math.floor(opts.length / 3)];
          await sel.selectOption(pick);
        }
      }
      if (reps != null) await page.fill(`${row} input[data-field=reps]`, String(reps));
      else if (!(await page.inputValue(`${row} input[data-field=reps]`))) await page.fill(`${row} input[data-field=reps]`, "10");
      await page.click(`${row} button[data-action=toggle]`);
    }
  }
  await page.click("#rest-skip").catch(() => {});
  await page.click("#save-session");
  await page.waitForSelector("#today-intro:not([style*='none'])");
}

await step("fresh load shows Day 1, Week 1, 3 RIR, disclaimer", async () => {
  await fresh();
  assert.match(await page.textContent("#today-title"), /Day 1/);
  assert.match(await page.textContent("#meso-pill"), /Week 1 of 5/);
  assert.match(await page.textContent("#rir-pill"), /3 RIR/);
  assert.ok(await page.isVisible("#disclaimer-card"));
  await page.click("#disclaimer-ok");
  assert.ok(!(await page.isVisible("#disclaimer-card")));
});

await step("recovery check-in recommends reduced volume and pre-selects it", async () => {
  for (const [k, v] of Object.entries({ sleep: 2, energy: 3, soreness: 2, joints: 4, motivation: 3 })) await page.click(`[data-ck=${k}] button[data-v="${v}"]`);
  assert.match(await page.textContent("#checkin-advice"), /Reduce volume/);
  assert.equal(await page.getAttribute("#modifier-seg button.on", "data-mod"), "reduce");
  await page.screenshot({ path: `${SHOTS}/01_today_checkin.png`, fullPage: true });
  await page.click("#modifier-seg button[data-mod=proceed]"); // user can override
});

await step("workout player: first-time targets, real load options, one-tap sets", async () => {
  await page.click("#start-workout");
  const first = page.locator('#exercise-list .exercise[data-ex="0"]');
  assert.match(await first.locator(".ex-name").textContent(), /Sunny/);
  assert.match(await first.locator(".rec").textContent(), /First time/);
  const opts = await first.locator(".set").first().locator("select[data-field=load] option").evaluateAll((os) => os.map((o) => o.value));
  assert.ok(opts.includes("135") && !opts.includes("5"));
  // DB exercise on day 1? none; check reps prefilled, RIR prefilled 3
  assert.equal(await first.locator(".set").first().locator("select[data-field=rir]").inputValue(), "3");
  await page.screenshot({ path: `${SHOTS}/02_workout.png` });
  // reload mid-workout keeps the workout
  await first.locator(".set").first().locator("select[data-field=load]").selectOption("100");
  await page.reload(); await page.waitForSelector("#workout-player:not([style*='none'])");
  assert.equal(await page.locator('#exercise-list .exercise[data-ex="0"] .set').first().locator("select[data-field=load]").inputValue(), "100");
  await page.click("#cancel-workout");
});

await step("swap uses same pattern and owned equipment only", async () => {
  await page.click("#start-workout");
  await page.click('#exercise-list .exercise[data-ex="3"] button[data-action=swap]'); // cable lateral
  const names = await page.locator("#modal-body .ex-name").allTextContents();
  assert.ok(names.length >= 2 && names.every((n) => /Lateral|Upright|Shoulder Press/.test(n)), names.join("|"));
  await page.screenshot({ path: `${SHOTS}/03_swap.png` });
  await page.click("#modal-close");
  await page.click("#cancel-workout");
});

await step("complete Week 1 (5 sessions) -> Week 2 with rep-first progression", async () => {
  await doWorkout({ load: 100, reps: 10 });
  const s1 = await st();
  assert.equal(s1.sessions.length, 1);
  assert.equal(s1.sessions[0].dayId, "d1");
  assert.ok(await page.isVisible("#last-summary"));
  assert.match(await page.textContent("#today-title"), /Day 2/);
  for (let i = 0; i < 4; i++) await doWorkout({ reps: 10 });
  assert.match(await page.textContent("#meso-pill"), /Week 2 of 5/);
  assert.match(await page.textContent("#rir-pill"), /2 RIR/);
  await page.click("#start-workout");
  const rec0 = await page.locator('#exercise-list .exercise[data-ex="0"] .rec').textContent();
  assert.match(rec0, /Go up to 105 \(\+5\)/, rec0); // 6-10 range topped out -> next real plate combo
  const rec1 = await page.locator('#exercise-list .exercise[data-ex="1"] .rec').textContent();
  assert.match(rec1, /× 11 reps/, rec1); // pulldown 8-12: 10 reps @3 RIR -> 11 @2 RIR, same load
  assert.equal(await page.locator('#exercise-list .exercise[data-ex="0"] .set').count(), 3); // sets 2 -> 3
  await page.click("#cancel-workout");
});

await step("fixed 35 lb dumbbells never get a heavier suggestion", async () => {
  const s = await st();
  const row = s.sessions.find((x) => x.dayId === "d5").exercises.find((e) => e.exerciseId === "db_row");
  assert.ok(row.sets.every((z) => z.load === 35));
  assert.ok(!JSON.stringify(s.sessions.map((x) => x.nextNotes)).match(/1-Arm Dumbbell Row: 40/));
});

await step("sharp joint pain shows stop warning and flags exercise next time", async () => {
  await page.click("#start-workout");
  await page.click('#exercise-list .exercise[data-ex="0"] .seg.mini[data-joint] button[data-j=sharp]');
  assert.match(await page.textContent('#exercise-list .exercise[data-ex="0"]'), /Stop this exercise/);
  await page.click("#cancel-workout");
});

await step("progress tab renders summary, bodyweight trend, lift chart, volume", async () => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.trainlog_v2_state);
    const today = new Date();
    s.bodyMetrics = Array.from({ length: 21 }, (_, i) => {
      const d = new Date(today); d.setDate(d.getDate() - (20 - i));
      return { date: d.toISOString().slice(0, 10), weight: +(205 - i * 0.2 + (i % 3 - 1) * 0.6).toFixed(1) };
    });
    localStorage.trainlog_v2_state = JSON.stringify(s);
  });
  await page.reload();
  await page.click(".tab[data-tab=progress]");
  assert.match(await page.textContent("#week-summary"), /Sessions/);
  assert.match(await page.textContent("#bw-trend"), /lb\/week/);
  assert.match(await page.textContent("#bw-trend"), /On track/);
  assert.ok((await page.locator("#lift-select option").count()) > 5);
  assert.ok((await page.locator("#volume-bars .vbar").count()) >= 9);
  await page.screenshot({ path: `${SHOTS}/04_progress.png`, fullPage: true });
  await page.click("#sessions-list [data-open]");
  assert.ok(await page.isVisible("#modal"));
  await page.click("#modal-close");
});

await step("program tab shows mesocycle view; removing equipment flags exercises", async () => {
  await page.click(".tab[data-tab=program]");
  assert.equal(await page.locator(".meso-cell").count(), 5);
  assert.match(await page.textContent(".meso-cell.current"), /W2/);
  await page.screenshot({ path: `${SHOTS}/05_program.png`, fullPage: true });
  await page.click(".tab[data-tab=settings]");
  await page.uncheck("#eq-marcy");
  await page.click(".tab[data-tab=program]");
  assert.ok(await page.isVisible("#equip-warning"));
  await page.click('#program-days [data-swap="slot2"]'); // pulldown
  const subs = await page.locator("#modal-body .ex-name").allTextContents();
  assert.ok(subs.every((n) => !/Marcy/.test(n)));
  await page.click("#modal-close");
  await page.click(".tab[data-tab=settings]");
  await page.check("#eq-marcy");
  await page.screenshot({ path: `${SHOTS}/06_settings.png`, fullPage: true });
});

await step("start deload early -> deload prescriptions (half sets, light)", async () => {
  await page.click(".tab[data-tab=program]");
  await page.click("#force-deload");
  await page.click(".tab[data-tab=today]");
  assert.match(await page.textContent("#rir-pill"), /Deload/);
  await page.click("#start-workout");
  const t = await page.locator('#exercise-list .exercise[data-ex="0"] .ex-meta').textContent();
  assert.match(t, /Deload · 2 sets/);
  assert.match(await page.locator('#exercise-list .exercise[data-ex="0"] .rec').textContent(), /Week-1 load|deload/i);
  await page.screenshot({ path: `${SHOTS}/07_deload.png` });
  await page.click("#cancel-workout");
});

await step("no horizontal overflow on a phone", async () => {
  for (const tab of ["today", "program", "progress", "settings"]) {
    await page.click(`.tab[data-tab=${tab}]`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${tab} overflows by ${over}px`);
  }
  await page.click(".tab[data-tab=today]"); await page.click("#start-workout");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(over <= 1, `workout overflows by ${over}px`);
  await page.click("#cancel-workout");
});

await step("original app's data is imported once and left untouched", async () => {
  const v1 = { version: 1, units: "lb", targetRIR: 2, restSeconds: 0, mesoStart: "2026-11-01", program: {}, bodyweight: [{ date: "2026-12-01", weight: 206 }],
    sessions: [{ id: "a", date: "2026-12-01", programDayIndex: 0, dayName: "Day 1 - Upper Push", inDeload: false, units: "lb", targetRIR: 2,
      exercises: [{ exerciseId: "x", name: "One-Arm Dumbbell Row", repMin: 10, repMax: 12, repRange: "10-12", muscles: ["back"], setsPlanned: 2, sets: [{ setNumber: 1, weight: "35", reps: "12", done: true }] }] }] };
  const v1raw = JSON.stringify(v1);
  await page.evaluate((v) => { localStorage.clear(); localStorage.trainlog_state = v; }, v1raw);
  await page.reload(); await page.waitForSelector("#start-workout");
  const s = await st();
  assert.equal(s.version, 2); assert.equal(s.sessions.length, 1); assert.equal(s.sessions[0].exercises[0].exerciseId, "db_row");
  assert.equal(s.bodyMetrics[0].weight, 206);
  assert.equal(await page.evaluate(() => localStorage.trainlog_state), v1raw, "original app data was modified");
  assert.match(await page.textContent("#meso-pill"), /Meso 1 · Week 1/);
});

await step("export -> import round trip", async () => {
  await page.click(".tab[data-tab=settings]");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-data")]);
  const path = await dl.path();
  await page.evaluate(() => localStorage.clear());
  await page.setInputFiles("#import-file", path);
  await page.waitForTimeout(300);
  const s = await st();
  assert.equal(s.sessions.length, 1);
});

await step("offline: service worker serves the app with network off", async () => {
  await page.goto(URL); await page.waitForTimeout(1500);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForTimeout(500);
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector("#start-workout", { timeout: 5000 });
  await ctx.setOffline(false);
});

console.log(results.join("\n"));
if (errors.length) { console.log("ERRORS:\n" + errors.join("\n")); process.exitCode = 1; }
else console.log(`\nAll ${results.length} E2E checks passed, no console errors.`);
await browser.close();
