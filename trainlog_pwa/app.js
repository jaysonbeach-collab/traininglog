
/* TrainLog: phone-only workout PWA
   Data is stored locally in localStorage under key "trainlog_state".
   This is an original design: mesocycles, reps-first progression, deload.
*/
(function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const DEFAULT_STATE = {
    version: 1,
    units: "lb",
    targetRIR: 2,
    restSeconds: 0,
    mesoStart: null, // yyyy-mm-dd
    program: buildDefaultProgram(),
    sessions: [],
    bodyweight: []
  };

  function buildDefaultProgram() {
    // 5-day plan matching your equipment
    return {
      name: "5-Day Strength + Aesthetics",
      description: "Upper/Lower with delts, chest, quads priority. 4 build weeks + 1 deload.",
      days: [
        {
          name: "Day 1 - Upper Push",
          focus: "Chest, Delts, Triceps",
          exercises: [
            ex("Dumbbell Bench Press", "6-10", ["chest","triceps","front_delts"], 4),
            ex("Incline Dumbbell Press", "8-12", ["chest","triceps","front_delts"], 3),
            ex("Seated Dumbbell Shoulder Press", "8-12", ["front_delts","triceps"], 3),
            ex("Dumbbell Lateral Raise", "12-20", ["lateral_delts"], 4),
            ex("Cable Triceps Pushdown", "10-15", ["triceps"], 3)
          ]
        },
        {
          name: "Day 2 - Lower (Quad Bias)",
          focus: "Quads, Hamstrings, Calves",
          exercises: [
            ex("Goblet Squat", "8-12", ["quads","glutes"], 4),
            ex("Leg Press (machine)", "10-15", ["quads","glutes"], 4),
            ex("Dumbbell Romanian Deadlift", "8-12", ["hamstrings","glutes","back"], 3),
            ex("Leg Extension (machine)", "12-20", ["quads"], 4),
            ex("Standing Calf Raise", "10-15", ["calves"], 4)
          ]
        },
        {
          name: "Day 3 - Upper Pull",
          focus: "Back, Rear Delts, Biceps",
          exercises: [
            ex("Lat Pulldown (machine)", "8-12", ["back","biceps"], 4),
            ex("Seated Cable Row (machine)", "8-12", ["back","biceps"], 4),
            ex("One-Arm Dumbbell Row", "10-12", ["back","biceps"], 3),
            ex("Face Pull (cable)", "12-20", ["rear_delts","upper_back"], 4),
            ex("Alternating Dumbbell Curl", "10-15", ["biceps"], 3)
          ]
        },
        {
          name: "Day 4 - Lower (Glute/Ham)",
          focus: "Hamstrings, Glutes, Calves",
          exercises: [
            ex("Dumbbell Romanian Deadlift", "6-10", ["hamstrings","glutes","back"], 4),
            ex("Leg Curl (machine)", "10-15", ["hamstrings"], 4),
            ex("Reverse Lunge (dumbbells)", "8-12/leg", ["glutes","quads"], 3),
            ex("Dumbbell Hip Thrust", "10-15", ["glutes"], 3),
            ex("Seated Calf Raise", "12-20", ["calves"], 4)
          ]
        },
        {
          name: "Day 5 - Upper Aesthetics",
          focus: "Delts, Arms, Chest",
          exercises: [
            ex("Incline Dumbbell Fly", "12-15", ["chest"], 3),
            ex("Lateral Raise (cable or DB)", "15-20", ["lateral_delts"], 4),
            ex("Upright Row (light DB)", "10-12", ["delts","traps"], 3),
            ex("Overhead Dumbbell Triceps Extension", "10-15", ["triceps"], 4),
            ex("Hammer Curl", "10-15", ["biceps"], 4)
          ]
        }
      ]
    };
  }

  function ex(name, repRange, muscles, sets) {
    const [min,max] = parseRepRange(repRange);
    return {
      id: uid(),
      name,
      repRange,
      repMin: min,
      repMax: max,
      muscles,
      baseSets: sets,
      // progression values stored per exercise id
      progression: { workingWeight: null }
    };
  }

  function parseRepRange(s) {
    // supports "8-12" or "8-12/leg"
    const clean = s.split("/")[0].trim();
    const parts = clean.split("-").map(x => parseInt(x.trim(),10));
    if (parts.length === 2 && parts.every(Number.isFinite)) return parts;
    return [8,12];
  }

  function uid() {
    return Math.random().toString(16).slice(2) + Date.now().toString(16);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem("trainlog_state");
      if (!raw) return structuredClone(DEFAULT_STATE);
      const st = JSON.parse(raw);
      return { ...structuredClone(DEFAULT_STATE), ...st };
    } catch (e) {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    localStorage.setItem("trainlog_state", JSON.stringify(state));
  }

  function todayISO() {
    const d = new Date();
    const tz = d.getTimezoneOffset() * 60000;
    return new Date(d - tz).toISOString().slice(0,10);
  }

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function getWeekInfo() {
    // Mesocycle: 4 build weeks + 1 deload week (week 5)
    if (!state.mesoStart) {
      const iso = todayISO();
      state.mesoStart = iso;
      saveState();
    }
    const start = new Date(state.mesoStart + "T00:00:00");
    const now = new Date();
    const days = Math.floor((now - start) / (1000*60*60*24));
    const weekIndex = Math.floor(days / 7); // 0-based
    const cycleWeek = (weekIndex % 5) + 1; // 1..5
    const inDeload = (cycleWeek === 5);
    return { cycleWeek, inDeload, weekIndex };
  }

  function getTodayDayIndex() {
    // Suggests which training day based on last saved session.
    const last = state.sessions[0];
    if (!last) return 0;
    const next = (last.programDayIndex + 1) % state.program.days.length;
    return next;
  }

  function renderTabs() {
    $$(".tab").forEach(btn => {
      btn.addEventListener("click", () => {
        $$(".tab").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const tab = btn.dataset.tab;
        showView(tab);
      });
    });
  }

  function showView(tab) {
    $("#view-today").style.display = tab === "today" ? "" : "none";
    $("#view-program").style.display = tab === "program" ? "" : "none";
    $("#view-progress").style.display = tab === "progress" ? "" : "none";
    $("#view-settings").style.display = tab === "settings" ? "" : "none";
    if (tab === "program") renderProgram();
    if (tab === "progress") renderProgress();
    if (tab === "settings") renderSettings();
  }

  function renderTodayHeader() {
    const wi = getWeekInfo();
    const di = getTodayDayIndex();
    const day = state.program.days[di];
    $("#today-title").textContent = day.name;
    $("#today-meta").textContent = day.focus;
    $("#meso-pill").textContent = `Week ${wi.cycleWeek} of 5`;
    $("#rir-pill").textContent = `Target: ${state.targetRIR} RIR`;
    $("#deload-pill").textContent = wi.inDeload ? "Deload: Yes" : "Deload: No";
    $("#subtitle").textContent = state.program.name;
  }

  function startWorkout() {
    const wi = getWeekInfo();
    const di = getTodayDayIndex();
    const day = state.program.days[di];

    $("#workout-player").style.display = "";
    $("#start-workout").style.display = "none";
    $("#workout-name").textContent = day.name;
    $("#workout-desc").textContent = wi.inDeload
      ? "Deload week: half the sets, easy effort."
      : "Build week: hit the rep range with clean form.";
    renderWorkout(day, di, wi.inDeload);
  }

  function finishWorkoutUI() {
    $("#workout-player").style.display = "none";
    $("#start-workout").style.display = "";
    $("#exercise-list").innerHTML = "";
    $("#save-hint").textContent = "";
  }

  function setsForWeek(baseSets, inDeload) {
    return inDeload ? Math.max(1, Math.floor(baseSets * 0.5)) : baseSets;
  }

  function suggestedWeight(exObj) {
    // If no weight, return empty. User fills first time.
    const w = exObj.progression?.workingWeight;
    if (!w) return "";
    return w;
  }

  function renderWorkout(day, dayIndex, inDeload) {
    const container = $("#exercise-list");
    container.innerHTML = "";

    const live = {
      programDayIndex: dayIndex,
      date: todayISO(),
      inDeload,
      targetRIR: state.targetRIR,
      units: state.units,
      exercises: day.exercises.map(e => ({
        exerciseId: e.id,
        name: e.name,
        repMin: e.repMin,
        repMax: e.repMax,
        repRange: e.repRange,
        muscles: e.muscles,
        setsPlanned: setsForWeek(e.baseSets, inDeload),
        sets: Array.from({length: setsForWeek(e.baseSets, inDeload)}, (_, i) => ({
          setNumber: i+1,
          weight: suggestedWeight(e),
          reps: "",
          done: false
        }))
      }))
    };

    container.appendChild(buildWorkoutDOM(live));
    attachWorkoutHandlers(live);
  }

  function buildWorkoutDOM(live) {
    const frag = document.createDocumentFragment();
    live.exercises.forEach((ex, exIdx) => {
      const wrap = document.createElement("div");
      wrap.className = "exercise";
      wrap.innerHTML = `
        <div class="ex-head">
          <div>
            <div class="ex-name">${escapeHtml(ex.name)}</div>
            <div class="ex-meta">Target reps: ${ex.repRange} • Sets: ${ex.setsPlanned}</div>
          </div>
          <button class="ghost" data-action="copy-down" data-ex="${exIdx}">Copy</button>
        </div>
        <div class="sets" id="sets-${exIdx}"></div>
      `;
      const setsDiv = wrap.querySelector(`#sets-${exIdx}`);
      ex.sets.forEach((s, sIdx) => {
        const row = document.createElement("div");
        row.className = "set";
        row.innerHTML = `
          <div class="badge">S${s.setNumber}</div>
          <input class="input" inputmode="decimal" placeholder="Weight" data-ex="${exIdx}" data-set="${sIdx}" data-field="weight" value="${escapeAttr(s.weight)}" />
          <input class="input" inputmode="numeric" placeholder="Reps" data-ex="${exIdx}" data-set="${sIdx}" data-field="reps" value="${escapeAttr(s.reps)}" />
          <button data-action="toggle" data-ex="${exIdx}" data-set="${sIdx}">Done</button>
        `;
        setsDiv.appendChild(row);
      });
      frag.appendChild(wrap);
    });
    return frag;
  }

  function attachWorkoutHandlers(live) {
    // Inputs
    $$("#exercise-list input").forEach(inp => {
      inp.addEventListener("input", (e) => {
        const exIdx = parseInt(e.target.dataset.ex, 10);
        const setIdx = parseInt(e.target.dataset.set, 10);
        const field = e.target.dataset.field;
        live.exercises[exIdx].sets[setIdx][field] = e.target.value;
      });
    });

    // Buttons inside workout
    $$("#exercise-list button").forEach(btn => {
      const action = btn.dataset.action;
      if (action === "toggle") {
        btn.addEventListener("click", () => {
          const exIdx = parseInt(btn.dataset.ex, 10);
          const setIdx = parseInt(btn.dataset.set, 10);
          const s = live.exercises[exIdx].sets[setIdx];
          s.done = !s.done;
          btn.classList.toggle("done", s.done);
          btn.textContent = s.done ? "Done" : "Done";
        });
      }
      if (action === "copy-down") {
        btn.addEventListener("click", () => {
          const exIdx = parseInt(btn.dataset.ex, 10);
          const ex = live.exercises[exIdx];
          const first = ex.sets[0]?.weight || "";
          ex.sets.forEach(s => { if (!s.weight) s.weight = first; });
          // re-render just this exercise input values
          $$("#exercise-list input").forEach(inp => {
            if (parseInt(inp.dataset.ex,10) === exIdx && inp.dataset.field === "weight") {
              const setIdx = parseInt(inp.dataset.set,10);
              inp.value = ex.sets[setIdx].weight;
            }
          });
        });
      }
    });

    // Rest timer toggle
    $("#rest-timer").textContent = state.restSeconds ? `Rest: ${state.restSeconds}s` : "Rest: Off";
    $("#rest-timer").onclick = () => {
      if (!state.restSeconds) return;
      startRestCountdown(state.restSeconds);
    };

    // Save session
    $("#save-session").onclick = () => saveSession(live);

    $("#save-hint").textContent = "Tip: first time through, enter working weights. Next week will suggest updates.";
  }

  let restInterval = null;
  function startRestCountdown(seconds) {
    const btn = $("#rest-timer");
    if (restInterval) clearInterval(restInterval);
    let t = seconds;
    btn.textContent = `Rest: ${t}s`;
    restInterval = setInterval(() => {
      t -= 1;
      if (t <= 0) {
        clearInterval(restInterval);
        restInterval = null;
        btn.textContent = state.restSeconds ? `Rest: ${state.restSeconds}s` : "Rest: Off";
        try { navigator.vibrate && navigator.vibrate([200,100,200]); } catch {}
      } else {
        btn.textContent = `Rest: ${t}s`;
      }
    }, 1000);
  }

  function saveSession(live) {
    // Validate minimal
    const completedSets = [];
    live.exercises.forEach(ex => {
      ex.sets.forEach(s => {
        if (s.done && (s.reps !== "" || s.weight !== "")) completedSets.push({ex: ex.name, ...s});
      });
    });
    if (!completedSets.length) {
      $("#save-hint").textContent = "Nothing marked Done yet. Mark sets Done before saving.";
      return;
    }

    // Progression update (reps-first then weight)
    const progNotes = [];
    const day = state.program.days[live.programDayIndex];

    day.exercises.forEach((exObj, idx) => {
      const exLog = live.exercises[idx];
      const repsDone = exLog.sets.filter(s => s.done).map(s => parseInt(s.reps,10)).filter(Number.isFinite);
      const weightsDone = exLog.sets.filter(s => s.done).map(s => parseFloat(s.weight)).filter(Number.isFinite);

      if (!weightsDone.length) return;

      const avgReps = repsDone.length ? repsDone.reduce((a,b)=>a+b,0)/repsDone.length : null;
      const w = weightsDone[0]; // assume same
      // Store the working weight for next time
      exObj.progression = exObj.progression || {};
      exObj.progression.workingWeight = w;

      // Suggest next weight for next session (not during deload)
      if (!live.inDeload && avgReps !== null) {
        const top = exObj.repMax;
        const bottom = exObj.repMin;
        const rir = live.targetRIR;

        // rule: if avg reps >= top and most sets completed, add small weight
        const completedCount = repsDone.length;
        const plannedCount = exLog.setsPlanned;
        const completionRatio = completedCount / plannedCount;

        let suggest = w;
        if (completionRatio >= 0.8 && avgReps >= top) {
          suggest = bumpWeight(w, state.units);
          progNotes.push(`${exObj.name}: +${suggest-w}${state.units} next time`);
        } else if (avgReps < bottom) {
          // too heavy, keep weight and focus on reps
          progNotes.push(`${exObj.name}: hold weight, aim for reps`);
        }
        exObj.progression.nextSuggestedWeight = suggest;
      } else {
        exObj.progression.nextSuggestedWeight = exObj.progression.workingWeight;
      }
    });

    const session = {
      id: uid(),
      date: live.date,
      programDayIndex: live.programDayIndex,
      dayName: state.program.days[live.programDayIndex].name,
      inDeload: live.inDeload,
      units: live.units,
      targetRIR: live.targetRIR,
      exercises: live.exercises,
      progressionNotes: progNotes
    };

    state.sessions.unshift(session);
    // keep last 200 sessions
    state.sessions = state.sessions.slice(0, 200);
    saveState();

    $("#save-hint").textContent = "Saved. Next time, the app will prefill your last working weights.";
    $("#start-workout").textContent = "Start Next";
    finishWorkoutUI();
    renderTodayHeader();
  }

  function bumpWeight(w, units) {
    // keep it simple and joint-friendly
    if (units === "kg") {
      const bump = 2.5;
      return roundTo(w + bump, 0.5);
    }
    const bump = 5;
    return roundTo(w + bump, 1);
  }

  function roundTo(n, step) {
    return Math.round(n / step) * step;
  }

  function renderProgram() {
    const root = $("#program-days");
    root.innerHTML = "";
    state.program.days.forEach((d, i) => {
      const card = document.createElement("div");
      card.className = "item";
      const exList = d.exercises.map(e => `<li>${escapeHtml(e.name)} <span class="muted small">(${escapeHtml(e.repRange)}, ${e.baseSets} sets)</span></li>`).join("");
      card.innerHTML = `
        <div class="h2">${escapeHtml(d.name)}</div>
        <div class="muted small">${escapeHtml(d.focus)}</div>
        <ul class="muted" style="margin:10px 0 0 18px; padding:0;">${exList}</ul>
      `;
      root.appendChild(card);
    });
  }

  function renderProgress() {
    renderSessionsList();
    renderBWChart();
    renderVolumeChart();
    $("#bw-add").onclick = addBodyweight;
  }

  function renderSessionsList() {
    const list = $("#sessions-list");
    list.innerHTML = "";
    const sessions = state.sessions.slice(0, 12);
    if (!sessions.length) {
      list.innerHTML = `<div class="muted small">No sessions yet. Save your first workout and it will show up here.</div>`;
      return;
    }
    sessions.forEach(s => {
      const div = document.createElement("div");
      div.className = "item";
      const notes = (s.progressionNotes || []).slice(0,4).map(n => `<div class="muted small">• ${escapeHtml(n)}</div>`).join("");
      div.innerHTML = `
        <div class="row space">
          <div>
            <div style="font-weight:900">${escapeHtml(s.dayName)}</div>
            <div class="muted small">${escapeHtml(s.date)}${s.inDeload ? " • Deload" : ""}</div>
          </div>
          <button class="ghost" data-open="${s.id}">Open</button>
        </div>
        ${notes ? `<div style="margin-top:8px">${notes}</div>` : ""}
      `;
      list.appendChild(div);
    });

    $$("#sessions-list button[data-open]").forEach(btn => {
      btn.onclick = () => openSession(btn.dataset.open);
    });
  }

  function openSession(id) {
    const s = state.sessions.find(x => x.id === id);
    if (!s) return;
    // show today view with readonly replay
    $$(".tab").forEach(b => b.classList.remove("active"));
    document.querySelector('.tab[data-tab="today"]').classList.add("active");
    showView("today");

    $("#workout-player").style.display = "";
    $("#start-workout").style.display = "none";
    $("#workout-name").textContent = s.dayName + " (saved)";
    $("#workout-desc").textContent = "Read-only session view.";
    const container = $("#exercise-list");
    container.innerHTML = "";

    const frag = document.createDocumentFragment();
    s.exercises.forEach((ex) => {
      const wrap = document.createElement("div");
      wrap.className = "exercise";
      const sets = ex.sets.map(st => {
        const w = st.weight === "" ? "?" : st.weight + s.units;
        const r = st.reps === "" ? "?" : st.reps;
        const ok = st.done ? "✓" : "";
        return `<li>${ok} ${w} × ${r}</li>`;
      }).join("");
      wrap.innerHTML = `
        <div class="ex-head">
          <div>
            <div class="ex-name">${escapeHtml(ex.name)}</div>
            <div class="ex-meta">Target reps: ${escapeHtml(ex.repRange)} • Sets: ${ex.setsPlanned}</div>
          </div>
        </div>
        <ul class="muted" style="margin:10px 0 0 18px; padding:0;">${sets}</ul>
      `;
      frag.appendChild(wrap);
    });
    container.appendChild(frag);

    $("#save-session").style.display = "none";
    $("#rest-timer").style.display = "none";
    $("#save-hint").textContent = "";

    $("#finish-workout").onclick = () => {
      $("#save-session").style.display = "";
      $("#rest-timer").style.display = "";
      finishWorkoutUI();
      renderTodayHeader();
    };
  }

  function addBodyweight() {
    const val = parseFloat($("#bw-input").value);
    if (!Number.isFinite(val)) {
      $("#bw-status").textContent = "Enter a number first.";
      return;
    }
    state.bodyweight.unshift({ date: todayISO(), weight: val });
    state.bodyweight = state.bodyweight.slice(0, 365);
    saveState();
    $("#bw-input").value = "";
    $("#bw-status").textContent = "Saved.";
    renderBWChart();
  }

  function renderBWChart() {
    const canvas = $("#bw-chart");
    const ctx = canvas.getContext("2d");
    const data = state.bodyweight.slice(0, 30).reverse();
    drawLineChart(ctx, canvas, data.map(d => d.weight), data.map(d => d.date.slice(5)));
  }

  function renderVolumeChart() {
    const canvas = $("#vol-chart");
    const ctx = canvas.getContext("2d");

    // Count sets per muscle group in last 28 days
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 28);

    const counts = {};
    const sessions = state.sessions.filter(s => new Date(s.date + "T00:00:00") >= cutoff);
    sessions.forEach(s => {
      s.exercises.forEach(ex => {
        const doneSets = ex.sets.filter(st => st.done).length;
        ex.muscles.forEach(m => {
          counts[m] = (counts[m] || 0) + doneSets;
        });
      });
    });

    const keys = Object.keys(counts).sort((a,b) => counts[b]-counts[a]).slice(0, 8);
    const vals = keys.map(k => counts[k]);
    drawBarChart(ctx, canvas, vals, keys.map(k => prettyMuscle(k)));
  }

  function prettyMuscle(k) {
    const map = {
      chest:"Chest", back:"Back", quads:"Quads", hamstrings:"Hamstrings", glutes:"Glutes",
      calves:"Calves", biceps:"Biceps", triceps:"Triceps",
      front_delts:"Front Delts", lateral_delts:"Lateral Delts", rear_delts:"Rear Delts",
      upper_back:"Upper Back", traps:"Traps", delts:"Delts"
    };
    return map[k] || k;
  }

  function clearCanvas(ctx, canvas) {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0,0,canvas.width,canvas.height);
  }

  function drawLineChart(ctx, canvas, values, labels) {
    clearCanvas(ctx, canvas);
    if (!values.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px sans-serif";
      ctx.fillText("No data yet", 20, 30);
      return;
    }
    const pad = 36;
    const w = canvas.width, h = canvas.height;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = (max - min) || 1;

    // axes
    ctx.strokeStyle = "#1f2a44";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, pad);
    ctx.lineTo(pad, h-pad);
    ctx.lineTo(w-pad, h-pad);
    ctx.stroke();

    // line
    ctx.strokeStyle = "#60a5fa";
    ctx.lineWidth = 2;
    ctx.beginPath();
    values.forEach((v, i) => {
      const x = pad + (i * (w - pad*2)) / Math.max(1, values.length-1);
      const y = (h - pad) - ((v - min) * (h - pad*2)) / range;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // labels
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px sans-serif";
    ctx.fillText(min.toFixed(1), 6, h - pad + 4);
    ctx.fillText(max.toFixed(1), 6, pad + 4);

    const step = Math.ceil(values.length / 6);
    for (let i = 0; i < labels.length; i += step) {
      const x = pad + (i * (w - pad*2)) / Math.max(1, values.length-1);
      ctx.fillText(labels[i], x-10, h - 14);
    }
  }

  function drawBarChart(ctx, canvas, values, labels) {
    clearCanvas(ctx, canvas);
    if (!values.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px sans-serif";
      ctx.fillText("No sessions yet", 20, 30);
      return;
    }
    const pad = 36;
    const w = canvas.width, h = canvas.height;
    const max = Math.max(...values) || 1;

    ctx.strokeStyle = "#1f2a44";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, pad);
    ctx.lineTo(pad, h-pad);
    ctx.lineTo(w-pad, h-pad);
    ctx.stroke();

    const barW = (w - pad*2) / values.length;
    for (let i=0;i<values.length;i++){
      const v = values[i];
      const x = pad + i*barW + 6;
      const bh = (v/max) * (h - pad*2);
      const y = (h - pad) - bh;
      ctx.fillStyle = "#2563eb";
      ctx.fillRect(x, y, barW - 12, bh);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px sans-serif";
      ctx.fillText(labels[i], x, h - 14);
    }
  }

  function renderSettings() {
    $("#meso-start").value = state.mesoStart || todayISO();
    $("#target-rir").value = String(state.targetRIR);
    $("#units").value = state.units;
    $("#rest-seconds").value = String(state.restSeconds);

    $("#meso-start").onchange = (e) => { state.mesoStart = e.target.value; saveState(); renderTodayHeader(); status("Saved."); };
    $("#target-rir").onchange = (e) => { state.targetRIR = parseInt(e.target.value,10); saveState(); renderTodayHeader(); status("Saved."); };
    $("#units").onchange = (e) => { state.units = e.target.value; saveState(); status("Saved."); };
    $("#rest-seconds").onchange = (e) => { state.restSeconds = parseInt(e.target.value,10); saveState(); status("Saved."); };

    $("#export-data").onclick = exportData;
    $("#import-file").onchange = importData;
    $("#reset-data").onclick = resetData;
  }

  function status(msg) {
    $("#settings-status").textContent = msg;
    setTimeout(() => { $("#settings-status").textContent = ""; }, 2500);
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], {type:"application/json"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `trainlog-export-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    status("Exported.");
  }

  function importData(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const obj = JSON.parse(reader.result);
        state = { ...structuredClone(DEFAULT_STATE), ...obj };
        saveState();
        renderTodayHeader();
        status("Imported.");
      } catch {
        status("Import failed.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function resetData() {
    if (!confirm("Reset all TrainLog data on this phone?")) return;
    state = structuredClone(DEFAULT_STATE);
    saveState();
    renderTodayHeader();
    status("Reset complete.");
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s).replace(/"/g,"&quot;"); }

  function registerSW() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
    }
  }

  // App bootstrap
  let state = loadState();
  saveState();

  renderTabs();
  renderTodayHeader();

  $("#start-workout").addEventListener("click", startWorkout);
  $("#finish-workout").addEventListener("click", () => {
    $("#save-session").style.display = "";
    $("#rest-timer").style.display = "";
    finishWorkoutUI();
    renderTodayHeader();
  });

  // Default view
  showView("today");
  registerSW();
})();
