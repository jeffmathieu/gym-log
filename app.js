const KEY = "gym-log", app = document.getElementById("app"), tabs = document.getElementById("tabs"), restBar = document.getElementById("rest");
let state = load(), picked = [], query = "", group = "", rest = null, sound = null, lastRoute = null, notice = "";

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (isLog(s)) return { ...freshState(), ...s }; } catch {}
  return freshState();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); notice = ""; }
  catch { notice = "This phone has no space left to save. Export your log in Settings."; }
  clearTimeout(syncSoon); syncSoon = setTimeout(sync, 1500);
}

/* ---------- upload to GitHub ---------- */
// The key is kept apart from the log, so it is never in a file you send or in the upload itself
const LINK = "gym-log-github";
let link = null, syncing = false, syncSoon = 0;
try { link = JSON.parse(localStorage.getItem(LINK)); } catch {}
const saveLink = () => link ? localStorage.setItem(LINK, JSON.stringify(link)) : localStorage.removeItem(LINK);
const PROBLEMS = {
  key: "GitHub no longer accepts the key. It may have expired. Make a new one and paste it in Settings.",
  access: "The key can't open gym-log-data. Give it access to that repository.",
  write: "The key can read but not upload. Set Contents to Read and write.",
  unreadable: "The log on GitHub can't be read, so nothing was changed there.",
  busy: "GitHub didn't answer properly. The app tries again by itself.",
  offline: "No connection. The app uploads when you're back online."
};
const needsYou = () => link && ["key", "access", "write", "unreadable"].includes(link.error);
const unsent = () => link && signature(state) !== link.sig;
// Draws the screen again, unless that would get in the way of what you are doing
const refresh = () => { if (["home", "progress", "targets", "settings", "history", "w"].includes(route()[0]) && !document.activeElement?.matches("input, textarea") && !document.querySelector("dialog[open]")) { const y = scrollY; render(); scrollTo(0, y); } };
async function sync(always) {
  if (!link || syncing || (always !== true && !unsent())) return;
  const mine = link;
  syncing = true;
  const { sig, error } = await syncLog({ key: mine.key, get: () => state, set: s => { state = s; save(); }, fetch: (...a) => fetch(...a) });
  syncing = false;
  if (link !== mine) return;
  if (error) link.error = error; else { delete link.error; link.sig = sig; link.at = Date.now(); }
  saveLink(); refresh();
  if (!error && unsent()) { clearTimeout(syncSoon); syncSoon = setTimeout(sync, 1500); }
}
const uploadText = () => link.error ? PROBLEMS[link.error] : !link.at || unsent() ? "Uploading…" : `Up to date. Last upload: ${day(link.at).toLowerCase()}, ${new Date(link.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const allExercises = () => [...EXERCISES, ...state.custom];
// A built-in exercise this version doesn't know yet (the log can be newer than the app) still gets a readable name. Your own have ids without words.
const unknownName = id => /^[a-z]{2,}(-[a-z0-9]+)+$/.test(id) ? cap(id.replaceAll("-", " ")) : "Deleted exercise";
const exercise = id => allExercises().find(x => x.id === id) || { id, name: unknownName(id), group: "", kind: "w", custom: true };
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";
const plural = (n, word) => `${show(n)} ${word}${n === 1 ? "" : "s"}`;
const DAY = 864e5;
const midnight = t => new Date(t).setHours(0, 0, 0, 0);
const day = t => {
  const ago = Math.round((midnight(Date.now()) - midnight(t)) / DAY), d = new Date(t);
  return ago === 0 ? "Today" : ago === 1 ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
};
const clock = ms => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(s % 60).padStart(2, "0")}`; };
const length = w => { const m = Math.max(1, Math.round((w.end - w.start) / 6e4)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const dateKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const go = (hash, replace) => replace ? location.replace("#" + hash) : (location.hash = hash);
const back = () => history.length > 1 ? history.back() : go("home", true);
const photo = (x, i = 0) => x.custom ? `<span class="photo blank" aria-hidden="true">${esc(x.name[0] || "?")}</span>` : drawing(x.id, i);
// A drawing is a list of shapes with 1 or 5 moments each; see draw_exercises.mjs
const place = (s, el) => { const [kind, , w, ...p] = s; if (kind === 1) { el.setAttribute("cx", p[0]); el.setAttribute("cy", p[1]); el.setAttribute("r", w); } else { el.setAttribute("d", "M" + p.join(" ") + (kind ? "Z" : "")); el.setAttribute("stroke-width", w); } };
const shape = ([kind, c, w, ...p]) => kind === 1 ? `<circle class="c${c} area" cx="${p[0]}" cy="${p[1]}" r="${w}"/>` : `<path class="c${c}${kind ? " area" : ""}" d="M${p.join(" ")}${kind ? "Z" : ""}" stroke-width="${w}"/>`;
const drawn = new Map();
function drawing(id, i, label) {
  const key = id + i + (label || "");
  if (!drawn.has(key)) drawn.set(key, `<svg class="photo" viewBox="0 0 360 240" preserveAspectRatio="xMidYMid slice" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${(DRAWINGS[id] || []).map(s => shape(s[i ? s.length - 1 : 0])).join("")}</svg>`);
  return drawn.get(key);
}
// Moves the big drawing on the exercise screen: to the end position, a short stop, and back
let moving = 0;
function move() {
  cancelAnimationFrame(moving);
  const svg = app.querySelector(".demo[data-move] svg"), d = svg && DRAWINGS[svg.parentNode.dataset.move];
  if (!d || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const parts = d.map((s, i) => [s, svg.children[i]]).filter(([s]) => s.length > 1), began = performance.now();
  const step = now => {
    if (!svg.isConnected) return;
    const c = (now - began) % 3600 / 1800, x = Math.max(0, Math.min(1, ((c < 1 ? c : 2 - c) - .14) / .72)), at = x * x * (3 - 2 * x) * 4, a = Math.min(3, Math.floor(at)), f = at - a;
    for (const [s, el] of parts) place(s[a].map((v, k) => k < 2 ? v : +(v + (s[a + 1][k] - v) * f).toFixed(1)), el);
    moving = requestAnimationFrame(step);
  };
  moving = requestAnimationFrame(step);
}
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = { target: "M5 21V4M5 4h13l-3 4.5L18 13H5", scale: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 11a4 4 0 0 1 8 0zM12 11l1.5-2", progress: "M4 17l5-6 4 3 7-8M15 6h5v5", plus: "M12 5v14M5 12h14", wand: "M5 19L15 9M17 3v4M15 5h4M19 11v4M17 13h4M8 4v3M6.5 5.5h3", home: "M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12", exercises: "M4 5h7v6H4zM4 14h7v6H4zM15 7h6M15 11h4M15 16h6M15 20h4", history: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", back: "M15 5l-7 7 7 7", drop: "M7 5v9h10M13 10l4 4-4 4", check: "M5 12.5l4.5 4.5L19 7.5", gear: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0" };
const top_ = (title, right = "") => `<header class="top"><button class="round" data-do="back" aria-label="Back">${icon(ICONS.back)}</button><h1>${title}</h1>${right}</header>`;

function ask(title, yes, no = "Cancel") {
  const box = document.getElementById("ask"), y = document.getElementById("ask-yes"), n = document.getElementById("ask-no");
  document.getElementById("ask-title").textContent = title; y.textContent = yes; n.textContent = no;
  return new Promise(done => {
    box.returnValue = ""; y.onclick = () => box.close("yes"); n.onclick = () => box.close("");
    box.onclose = () => done(box.returnValue === "yes"); box.showModal();
  });
}

// A small menu. Gives back the chosen value, or "" when closed.
function choose(title, options) {
  const box = document.createElement("dialog"); box.setAttribute("aria-label", title);
  box.innerHTML = `<h2>${esc(title)}</h2>${options.filter(Boolean).map(([v, l, c = ""]) => `<button class="btn plain ${c}" value="${v}">${esc(l)}</button>`).join("")}<button class="btn plain quiet" value="">Close</button>`;
  document.body.append(box);
  return new Promise(done => {
    box.onclick = e => { const b = e.target.closest("button"); if (b || e.target === box) box.close(b?.value || ""); };
    box.oncancel = () => { box.returnValue = ""; };
    box.onclose = () => { box.remove(); done(box.returnValue); }; box.showModal();
  });
}

// The front and back figure. color gives each muscle its fill; act makes the muscles buttons.
const bodyShapes = v => BODY[v].map(([m, x, y, ...c]) => [m, `M${x} ${y}C${c.join(" ")}Z`]);
const figure = (color, label, act) => `<div class="body">${["front", "back"].map(v => `<svg viewBox="-104 -2 208 452" role="img" aria-label="${v === "front" ? "Front" : "Back"}. ${label}">${bodyShapes(v).map(([m, d]) =>
  `<path d="${d}" ${m ? `class="m" style="fill:${color(m)}" data-m="${m}" ${act ? `data-do="${act}"` : ""}` : ""}/>`).join("")}</svg>`).join("")}</div>`;
function muscleMap(workouts, id) {
  const sets = muscleSets(state, workouts), most = Math.max(...Object.values(sets), 0), top = Object.entries(sets).sort((a, b) => b[1] - a[1]);
  const say = ([m, n]) => `${cap(m)} ${show(n)}`;
  return `${figure(m => sets[m] ? heat(sets[m] / most) : "var(--none)", top.length ? "Sets: " + top.map(say).join(", ") : "Nothing trained", "muscle")}
    <p class="legend" aria-hidden="true">Low <i></i> High volume</p><p class="soft center" id="${id}" data-map role="status">${top.length ? "Tap a muscle to see its sets" : "Nothing trained in this period"}</p>`;
}
const SPANS = { 7: "Week", 30: "Month", 90: "3 months", 0: "All" }; // days, 0 is everything
let span = 7;
try { const s = localStorage.getItem("gym-log-map"); if (s in SPANS) span = +s; } catch {}
let mapMode = "Volume";
try { const m = localStorage.getItem("gym-log-mode"); if (["Strength", "Goal"].includes(m)) mapMode = m; } catch {}
const badge = t => `<svg class="badge" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l8.5 3.2v6.4c0 5.3-3.6 9.3-8.5 11.4-4.9-2.1-8.5-6.1-8.5-11.4V4.7z" fill="${TIERS[t][1]}"/><path d="M12 6.2l1.8 3.7 4 .5-3 2.8.8 4-3.6-2-3.6 2 .8-4-3-2.8 4-.5z" fill="#fff" fill-opacity=".85"/></svg>`;
const rankFrom = r => `${exercise(r.ex).name}, ${setText(exercise(r.ex).kind, r.set).replaceAll(" ", "\u00a0")}`;
function strengthMap() {
  const r = ranks(state);
  if (!r) return `<p class="soft gap">To compare you with other lifters, the app needs your sex and body weight.</p><a class="btn plain" href="#calories">Fill in</a>`;
  const list = Object.entries(r).sort((a, b) => b[1].score - a[1].score);
  return `${figure(m => r[m] ? TIERS[r[m].tier][1] : "var(--skin)", list.length ? list.map(([m, x]) => `${cap(m)} ${TIERS[x.tier][0]}`).join(", ") : "No tiers yet", "muscle")}
    <p class="legend tiers" aria-hidden="true">${TIERS.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join("")}</p>
    <p class="soft center" data-map role="status">${list.length ? "Tap a muscle to see its tier" : "Log some sets to get your first tiers"}</p><a class="btn plain" href="#ranks">See all tiers</a>`;
}
const PLAY = `<svg class="solid" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>`;
// The week's goals on the figure: reached, started, or not yet
const goalFigure = list => { const by = Object.fromEntries(list.map(g => [g.part, g])); return figure(m => { const g = by[partOf(m)]; return !g ? "var(--skin)" : !g.left ? "var(--done)" : g.done ? "var(--some)" : "var(--none)"; }, list.map(g => `${g.part} ${show(g.done)} of ${g.goal} sets`).join(", ") || "No goals yet", "muscle"); };
const goalKey = `<p class="key" data-map role="status"><span><i class="k2"></i>Goal reached</span><span><i class="k1"></i>Started</span><span><i class="k0"></i>Not yet</span></p>`;
const goalRows = list => list.map(g => `<div class="goalrow"><span>${g.part}</span><i class="bar"><i style="width:${Math.min(100, g.done / g.goal * 100)}%;background:${g.left ? "var(--accent)" : "var(--good)"}"></i></i><b>${show(g.done)} / ${g.goal}</b></div>`).join("");
function goalMap() {
  const list = weekGoals(state), by = Object.fromEntries(list.map(g => [g.part, g])), left = list.filter(g => g.left);
  if (!list.length) return `<p class="soft gap">Choose how many sets you want to do per muscle each week. The map then shows what is left.</p><a class="btn plain" href="#goals">Set weekly goals</a>`;
  return `${figure(m => { const g = by[partOf(m)]; return !g ? "var(--skin)" : !g.left ? "var(--good)" : `color-mix(in srgb, var(--good) ${Math.round(g.done / g.goal * 65)}%, var(--none))`; }, list.map(g => `${g.part} ${show(g.done)} of ${g.goal} sets`).join(", "), "muscle")}
    <p class="soft center" data-map role="status">${left.length ? `${plural(left.length, "muscle")} to go this week` : "All goals reached this week!"}</p>${goalRows(list)}
    ${left.length ? `<button class="btn plain" data-do="make-rest">Make a workout for what's left</button>` : ""}<a class="btn plain" href="#goals">Change goals</a>`;
}
const musclesBlock = () => `<h2>Muscles <span class="soft">${mapMode === "Strength" ? "Past half year" : mapMode === "Goal" ? "This week" : span ? `Last ${span} days` : "All workouts"}</span></h2>
  <div class="choices spans three-up">${["Volume", "Goal", "Strength"].map(m => `<button data-do="map-mode" data-v="${m}" aria-pressed="${mapMode === m}">${m}</button>`).join("")}</div>
  ${mapMode === "Strength" ? strengthMap() : mapMode === "Goal" ? goalMap() : `${muscleMap(mapWorkouts(), "map")}<div class="choices spans gap">${[7, 30, 90, 0].map(d => `<button data-do="span" data-v="${d}" aria-pressed="${span === d}">${SPANS[d]}</button>`).join("")}</div>`}`;
const mapWorkouts = () => state.workouts.filter(w => !span || w.start > Date.now() - span * DAY);
const latestWeight = () => state.weights.slice().sort((a, b) => b.id < a.id ? -1 : 1)[0];
const setProfile = p => { state.profile = { ...state.profile, ...p, updated: Date.now() }; };
let maker = { parts: [], aim: "Muscle", size: "Normal", plan: null };

/* ---------- screens ---------- */
const workoutRow = w => `<a class="row" href="#w/${w.id}"><span class="stack">${photo(exercise(w.items[0]?.ex), 1)}</span>
  <span class="grow"><b>${esc(w.name)}</b><small>${day(w.start)} · ${plural(setCount(w.items), "set")} · ${length(w)}</small></span></a>`;

const screens = {
  home() {
    const now = Date.now(), monday = new Date(mondayOf(now)), goals = weekGoals(state), left = goals.filter(g => g.left), a = state.active, next = nextRoutine(state);
    const trained = new Set(state.workouts.map(w => dateKey(w.start))), count = state.workouts.filter(w => w.start >= +monday && w.start <= now).length;
    const week = [..."MTWTFSS"].map((l, i) => {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i), on = trained.has(dateKey(d));
      return `<li class="${on ? "on" : ""} ${dateKey(d) === dateKey(now) ? "today" : ""}"><span>${l}</span><i aria-label="${d.getDate()}, ${on ? "trained" : "no workout"}">${on ? icon(ICONS.check) : d.getDate()}</i></li>`;
    }).join("");
    const parts = next?.parts.map(p => p.toLowerCase()) || [], sentence = !goals.length ? "" : !left.length ? "You reached every goal this week." : parts.length ? `You still need ${parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " : ""}${parts.at(-1)}.` : "";
    return `<header class="top"><h1 class="big">This Week</h1><a class="round" href="#settings" aria-label="Settings">${icon(ICONS.gear)}</a></header>
    ${needsYou() ? `<a class="warn problem" href="#settings">Your log is not uploading. Open Settings to fix it.</a>` : ""}
    <section class="hero"><div class="hero-top"><b>${goals.length ? `${goals.length - left.length} of ${goals.length} muscle goals` : "No goals yet"}</b><span>${plural(count, "workout")}</span></div>
      <ul class="week" aria-label="This week">${week}</ul>
      ${goalFigure(goals)}
      ${goals.length ? goalKey : `<p class="key"><a href="#goals">Set weekly goals</a></p>`}
      ${a ? `<div class="upnext"><h2>${esc(a.name)} is still open</h2><p>Started ${day(a.start).toLowerCase()} at ${new Date(a.start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.</p><a class="btn pill" href="#workout">${PLAY}<span>Continue ${esc(a.name)}</span></a></div>`
      : next ? `<div class="upnext"><h2>Next: ${esc(next.routine.name)}</h2>${sentence ? `<p>${sentence}</p>` : ""}<button class="btn pill" data-do="start" data-id="${next.routine.id}">${PLAY}<span>Start ${esc(next.routine.name)}</span></button></div>`
      : `<div class="upnext"><button class="btn pill" data-do="start">${PLAY}<span>Start Workout</span></button></div>`}
    </section>
    ${goalsBlock()}<h2 class="over">Routines <a href="#routine/new">New</a></h2>
    ${state.routines.length ? `<div class="cells">${state.routines.map(r => `<div class="cell"><a href="#routine/${r.id}" aria-label="${esc(r.name)}, ${plural(r.items.length, "exercise")}. Edit">${r.items.length ? photo(exercise(r.items[0].ex), 1) : `<span class="photo blank"></span>`}
      <span class="grow"><b>${esc(r.name)}</b><small>${plural(r.items.length, "exercise")}</small></span></a><button class="play" data-do="start" data-id="${r.id}" aria-label="Start ${esc(r.name)}">${PLAY}</button></div>`).join("")}</div>` : `<p class="soft">No routines yet. Make one to start faster.</p>`}
    <div class="cells doing"><a class="cell" href="#make">${icon(ICONS.wand)}Make a Workout for Me</a>${a ? "" : `<button class="cell" data-do="start">${icon(ICONS.plus)}Start Empty Workout</button>`}${state.profile?.weightGoal || state.profile?.targets?.length ? "" : `<a class="cell" href="#targets">${icon(ICONS.target)}Set a Goal</a>`}</div>`;
  },

  progress() {
    const bw = latestWeight();
    return `<header class="top"><h1 class="big">Progress</h1></header>
    ${photoCard()}${recapCard()}
    <a class="row tool" href="#targets"><span class="grow"><b>My goals</b><small>${goalsLine()}</small></span></a>
    ${musclesBlock()}
    <h2>Body weight</h2>
    <form class="weigh" data-form="weigh"><label class="grow">${bw ? `${show(bw.kg)} kg <small>${day(new Date(bw.id.slice(3) + "T12:00").getTime())}</small>` : `<small>Not logged yet</small>`}</label>
      <input name="kg" inputmode="decimal" placeholder="kg" aria-label="Body weight today in kg" autocomplete="off"><button class="small">Log today</button></form>
    <h2>More</h2>
    <a class="row tool" href="#strength"><span class="grow"><b>1-rep max</b><small>Squat, bench press and deadlift</small></span></a>
    <a class="row tool" href="#calories"><span class="grow"><b>Calories</b><small>${calorieLine()}</small></span></a>
    <a class="row tool" href="#plates"><span class="grow"><b>Plates</b><small>Which plates go on the bar</small></span></a>
    <a class="row tool" href="#recap"><span class="grow"><b>Month recap</b><small>Your month in numbers, to share</small></span></a>
    <a class="row tool" href="#photos"><span class="grow"><b>Progress photos</b><small>Only on this phone</small></span></a>`;
  },

  exercises() { return `<header class="top"><h1 class="big">Exercises</h1><a class="textlink" href="#custom">New</a></header>${finder()}<div id="list">${exerciseList()}</div>`; },

  pick() {
    return `${top_("Add exercises", `<a class="textlink" href="#custom">New</a>`)}${finder()}<div id="list">${exerciseList(true)}</div>
      <div class="foot"><button class="btn" data-do="add-picked" ${picked.length ? "" : "disabled"}>${picked.length ? `Add ${plural(picked.length, "exercise")}` : "Tap exercises to add"}</button></div>`;
  },

  ex(id) {
    const x = exercise(id), past = sessions(state, id), old = past.flatMap(s => s.sets), [label, unit, f] = score[x.kind];
    const best = old.length ? old.reduce((a, b) => beats(x.kind, b, [a]) ? b : a) : null;
    return `${top_(esc(x.name))}
      ${x.custom ? "" : `<div class="demo" data-move="${x.id}">${drawing(x.id, 0, x.name)}${drawing(x.id, 1)}</div>`}
      <p class="tags">${[x.group, cap(x.gear), ...(x.muscles || []).map(cap)].filter((t, i, a) => t && a.findIndex(u => u.toLowerCase() === t.toLowerCase()) === i).map(t => `<span>${esc(t)}</span>`).join("")}</p>
      ${best ? `<div class="facts"><div><small>Best set</small><b>${setText(x.kind, best)}</b></div><div><small>Times done</small><b>${past.length}</b></div></div>
        ${past.length > 1 ? `<h2>${label}</h2>${line(past.slice(0, 20).reverse().map(s => ({ t: s.start, v: Math.max(...s.sets.map(f)) })), unit)}` : ""}
        <h2>Earlier</h2>${past.slice(0, 10).map(s => `<a class="row" href="#w/${s.id}"><span class="grow"><b>${day(s.start)}</b><small>${setLine(x.kind, s.sets)}</small></span></a>`).join("")}` : ""}
      ${exGoal(x)}
      ${x.how?.length ? `<h2>How to</h2><ol class="how">${x.how.map(h => `<li>${esc(h)}</li>`).join("")}</ol>` : ""}
      ${x.custom && state.custom.some(c => c.id === id) ? `<button class="btn plain danger" data-do="delete-custom" data-id="${id}">Delete exercise</button>` : ""}`;
  },

  custom() {
    return `${top_("New exercise")}<form class="stackform" data-form="custom">
      <label>Name<input name="name" required maxlength="40" autocomplete="off"></label>
      <label>Muscle group<select name="group">${GROUPS.map(g => `<option>${g}</option>`).join("")}</select></label>
      <label>What you log<select name="kind"><option value="w">Weight and reps</option><option value="b">Reps, extra weight if any</option><option value="t">Seconds</option><option value="c">Minutes and distance</option></select></label>
      <button class="btn">Save exercise</button></form>`;
  },

  history() {
    const months = Map.groupBy ? Map.groupBy(byDate(state), monthOf) : byDate(state).reduce((m, w) => m.set(monthOf(w), [...(m.get(monthOf(w)) || []), w]), new Map());
    return `<header class="top"><h1 class="big">History</h1></header>${[...months].map(([m, ws]) => `<h2>${m} <small>${plural(ws.length, "workout")}</small></h2>${ws.map(workoutRow).join("")}`).join("")
      || `<p class="soft empty">Your finished workouts show up here.</p>`}`;
  },

  w(id) {
    const w = state.workouts.find(x => x.id === id);
    if (!w) return `${top_("Workout")}<p class="soft empty">This workout was deleted.</p>`;
    const best = records(state, w), isBest = (ex, s) => best.some(r => r.ex === ex && r.set === s);
    return `${top_(esc(w.name), `<button class="textlink" data-do="edit-workout" data-id="${id}">Edit</button>`)}
      <p class="soft">${day(w.start)}, ${new Date(w.start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
      <div class="facts"><div><small>Time</small><b>${length(w)}</b></div><div><small>Lifted</small><b>${show(Math.round(volume(state, w)))} kg</b></div><div><small>Records</small><b>${best.length}</b></div></div>
      ${w.items.map((i, n) => { const x = exercise(i.ex), tip = sessions(state, i.ex)[0]?.id === w.id && advice(state, x); return `<section class="done ${i.with ? "with" : ""}">${w.items[n + 1]?.with && !i.with ? `<p class="super">Superset</p>` : ""}<a href="#ex/${x.id}">${photo(x)}<b>${esc(x.name)}</b></a>
        <ol>${grouped(i.sets).map(g => `<li ${g[0].warm ? `class="warmup" value="0"` : ""}>${g[0].warm ? "Warm-up " : ""}${g.map(s => `<span>${setText(x.kind, s)}${isBest(i.ex, s) ? `<em>Record</em>` : ""}</span>`).join(" → ")}</li>`).join("")}</ol>${tip ? `<p class="next">Next time: <b>${setText(x.kind, tip.goal)}</b>, ${tip.why}</p>` : ""}</section>`; }).join("")}
      ${Object.keys(muscleSets(state, [w])).length ? `<h2>Muscles</h2>${muscleMap([w], "map")}` : ""}
      ${w.note ? `<h2>Note</h2><p class="note">${esc(w.note)}</p>` : ""}
      ${!link && w.updated > state.sentAt ? `<button class="btn plain" data-do="export">Send log to your Mac</button>` : ""}
      <button class="btn plain danger" data-do="delete-workout" data-id="${id}">Delete workout</button>`;
  },

  workout() {
    const a = state.active;
    if (!a) return `${top_("Workout")}<p class="soft empty">No workout is running.</p>`;
    return `${top_(esc(a.name), a.editing ? "" : `<span class="time" id="elapsed">${clock(Date.now() - a.start)}</span>`)}
      ${(groups => a.items.map((it, n) => {
        const x = exercise(it.ex), past = sessions(state, it.ex, a.start, a.id), last = past[0]?.sets, old = past.flatMap(s => s.sets), f = FIELDS[x.kind];
        const group = groups.find(g => g.includes(n)), tip = !it.goal && !a.editing && advice(state, x, a.start, a.id);
        return `<section class="log ${it.with ? "with" : ""}" data-item="${n}">${group.length > 1 && !it.with ? `<p class="super">Superset: take turns, then rest</p>` : ""}<header><a href="#ex/${x.id}">${photo(x, 1)}<span class="grow"><b>${esc(x.name)}</b><small>${it.goal ? `<b class="goal">Goal: ${goalText(it.goal)}</b>` : tip ? `<b class="goal">${tip.stuck ? "Stuck? Go lighter: " : "Try "}${setText(x.kind, tip.goal).replaceAll(" ", "\u00a0")}</b>` : ""}${aimLine(x)}${last ? "Last: " + setLine(x.kind, last) : "First time"}</small></span></a></header>
          <div class="sets f${f.length}"><span class="h">Set</span>${f.map(([, l]) => `<span class="h">${l}</span>`).join("")}<span></span>
          ${it.sets.map((s, i) => { const h = hint(past[0]?.all, it.sets, i, it.goal), pr = s.done && !s.warm && old.length && beats(x.kind, s, old), nr = grouped(working(it.sets.slice(0, i + 1))).length;
            const name = s.warm ? "Warm-up" : `Set ${nr}${s.drop ? " drop" : ""}`, mark = pr ? "Record" : s.warm ? "W" : s.drop ? icon(ICONS.drop) : nr, c = `n ${pr ? "pr" : ""} ${s.drop ? "drop" : ""}`;
            return `${x.kind !== "c" ? `<button class="${c}" data-do="set-kind" data-n="${n}" data-i="${i}" aria-label="${name}. Change">${mark}</button>` : `<span class="${c}">${mark}</span>`}
            ${f.map(([k, l, mode]) => `<input inputmode="${mode}" data-n="${n}" data-i="${i}" data-k="${k}" value="${s[k] ?? ""}" placeholder="${h[k] ?? "–"}" aria-label="${esc(x.name)} ${name.toLowerCase()} ${l}" autocomplete="off" class="${s.done ? "ok" : ""} ${s.drop ? "drop" : ""}">`).join("")}
            <button class="tick ${s.done ? "ok" : ""} ${s.drop ? "drop" : ""}" data-do="tick" data-n="${n}" data-i="${i}" aria-pressed="${!!s.done}" aria-label="${name} done">${icon(ICONS.check)}</button>`; }).join("")}</div>
          <footer><button data-do="add-set" data-n="${n}" aria-label="Add set">+ Set</button>${x.kind !== "c" && it.sets.length ? `<button data-do="add-drop" data-n="${n}" aria-label="Add drop">+ Drop</button>` : ""}${it.sets.length > 1 ? `<button data-do="drop-set" data-n="${n}" aria-label="Remove last ${it.sets.at(-1).drop ? "drop" : "set"}">− ${it.sets.at(-1).drop ? "Drop" : "Set"}</button>` : ""}<button class="end" data-do="item-menu" data-n="${n}">More</button></footer></section>`;
      }).join(""))(supersets(a.items)) || `<p class="soft empty">Add your first exercise.</p>`}
      <a class="btn plain" href="#pick/workout">Add exercise</a>
      <textarea data-note placeholder="Note" aria-label="Note" rows="2">${esc(a.note || "")}</textarea>
      <button class="btn" data-do="finish">${a.editing ? "Save changes" : "Finish workout"}</button>
      <button class="btn plain danger" data-do="discard">${a.editing ? "Cancel editing" : "Discard workout"}</button>`;
  },

  routine() {
    const r = draft;
    return `${top_(r.isNew ? "New routine" : "Edit routine")}
      <input class="name" data-routine-name value="${esc(r.name)}" placeholder="Name" aria-label="Routine name" maxlength="30" autocomplete="off">
      ${r.items.map((it, n) => { const x = exercise(it.ex); return `<div class="row plan ${it.with ? "with" : ""}">${photo(x, 1)}<span class="grow">${it.with ? `<small class="super">Superset with above</small>` : ""}<b>${esc(x.name)}</b>
        <span class="step"><button data-do="r-less" data-n="${n}" aria-label="One set less">−</button><small>${plural(it.sets, "set")}</small><button data-do="r-more" data-n="${n}" aria-label="One set more">+</button></span></span>
        <span class="side"><button data-do="r-menu" data-n="${n}" aria-label="More for ${esc(x.name)}">More</button></span></div>`; }).join("")}
      <a class="btn plain" href="#pick/routine">Add exercise</a>
      <button class="btn" data-do="save-routine">Save routine</button>
      ${r.isNew ? "" : `<button class="btn plain danger" data-do="delete-routine">Delete routine</button>`}`;
  },

  make() {
    const m = maker, choice = (list, now, act) => `<div class="choices">${list.map(k => `<button data-do="${act}" data-v="${k}" aria-pressed="${[].concat(now).includes(k)}">${k}</button>`).join("")}</div>`;
    if (m.plan) return `${top_("Your workout", `<button class="textlink" data-do="replan">Change</button>`)}
      <p class="soft">${m.parts.join(", ")} · ${m.aim}</p>
      ${m.plan.map((l, n) => { const x = exercise(l.ex); return `<div class="row plan">${photo(x, 1)}<a class="grow" href="#ex/${x.id}"><b>${esc(x.name)}</b><span class="aim">${l.sets} × ${goalText(l.goal)}</span><small>${esc(l.goal.why)}</small></a>
        <span class="side"><button data-do="swap" data-n="${n}" aria-label="Swap ${esc(x.name)}">Swap</button><button data-do="unplan" data-n="${n}" aria-label="Remove ${esc(x.name)}">Remove</button></span></div>`; }).join("")}
      <button class="btn" data-do="start-plan" ${m.plan.length ? "" : "disabled"}>Start workout</button>
      <button class="btn plain" data-do="plan">Try another one</button><button class="btn plain" data-do="keep-plan" ${m.plan.length ? "" : "disabled"}>Save as routine</button>`;
    return `${top_("Make a workout")}<h2>What do you want to train?</h2>
      ${figure(x => m.parts.includes(partOf(x)) ? "var(--accent)" : "var(--none)", "Tap to choose", "part")}
      ${choice(Object.keys(PARTS), m.parts, "part")}
      <h2>Goal</h2>${choice(Object.keys(AIMS), m.aim, "aim")}<p class="soft gap">${AIMS[m.aim].sets} sets of ${AIMS[m.aim].lo} to ${AIMS[m.aim].hi} reps</p>
      <h2>Length</h2>${choice(Object.keys(SIZES), m.size, "size")}<p class="soft gap">${Math.max(SIZES[m.size], m.parts.length)} exercises</p>
      <div class="foot"><button class="btn" data-do="plan" ${m.parts.length ? "" : "disabled"}>${m.parts.length ? "Make workout" : "Choose at least one muscle"}</button></div>`;
  },

  ranks() {
    const r = ranks(state); if (!r) return `${top_("Tiers")}${strengthMap()}`;
    const all = Object.values(PARTS).flat(), have = all.filter(m => r[m]).sort((a, b) => r[b].score - r[a].score), none = all.filter(m => !r[m]), avg = overall(r);
    return `${top_("Tiers")}
      ${avg == null ? `<p class="soft">Log some sets to get your first tiers.</p>` : `<div class="rank first">${badge(Math.floor(avg))}<span class="grow"><small>Average of ${plural(have.length, "muscle")}</small><b>${TIERS[Math.floor(avg)][0]}</b></span></div>`}
      ${have.map(m => { const x = r[m], [name, color] = TIERS[x.tier]; return `<a class="rank" href="#ex/${x.ex}">${badge(x.tier)}<span class="grow"><b>${cap(m)} <em style="--t:${color}">${name}</em></b><small>Stronger than ${x.percent}%. ${esc(rankFrom(x))}</small>
        <i class="bar"><i style="width:${x.tier === 5 ? 100 : Math.max(3, (x.score - x.tier) * 100)}%;background:${color}"></i></i>${x.next ? `<small>${TIERS[x.tier + 1][0]} at ${x.next}</small>` : ""}</span></a>`; }).join("")}
      ${none.length ? `<h2>No tier yet</h2><p class="soft">${none.map(cap).join(", ")}</p>` : ""}
      <h2>How it works</h2><p class="soft">Your best set of the past half year is compared with lifters of your sex who log on Strength Level, for your body weight. They train seriously, so Gold is already good. Dumbbells count as the weight of one dumbbell. Half of those lifters reach Diamond, 20% reach Emerald and 5% reach Legend.</p>`;
  },

  goals() {
    const goals = state.profile?.goals || {};
    return `${top_("Weekly goals")}<p class="soft">Sets per muscle each week, from Monday. A set counts for half when a muscle only helps. For muscle growth, 10 to 20 sets a week is a common target; less is fine to start.</p>
      ${Object.keys(PARTS).map(p => `<div class="row goal-set"><b class="grow">${p}</b><span class="step"><button data-do="goal-step" data-p="${p}" data-d="-1" aria-label="${p}, one set less">−</button><small>${goals[p] ? plural(goals[p], "set") : "No goal"}</small><button data-do="goal-step" data-p="${p}" data-d="1" aria-label="${p}, one set more">+</button></span></div>`).join("")}
      <button class="btn plain" data-do="goal-all" data-v="10">10 sets for every muscle</button>${Object.keys(goals).length ? `<button class="btn plain danger" data-do="goal-all" data-v="0">Remove all goals</button>` : ""}`;
  },

  plates() {
    const p = plate, have = state.profile?.plates || PLATES, bar = state.profile?.bars?.[p.gear] ?? (p.gear === "barbell" ? 20 : 10);
    return `${top_("Plates")}
      <form class="plateform" data-form="none"><button type="button" class="round" data-do="plate-step" data-d="-2.5" aria-label="2.5 kg less">−</button><input name="kg" inputmode="decimal" value="${p.kg}" aria-label="Total weight in kg" autocomplete="off" data-plate><button type="button" class="round" data-do="plate-step" data-d="2.5" aria-label="2.5 kg more">+</button></form>
      <div id="plates">${plateResult(p.kg, bar, have)}</div>
      <h2>Bar</h2><div class="choices">${[20, 15, 10, 7.5].map(b => `<button data-do="bar" data-v="${b}" aria-pressed="${bar === b}">${b} kg</button>`).join("")}</div>
      <h2>Plates in your gym</h2><div class="choices">${PLATES.map(b => `<button data-do="has-plate" data-v="${b}" aria-pressed="${have.includes(b)}">${b}</button>`).join("")}</div>`;
  },

  // Your goals, each with what to do for it this week
  targets() {
    const w = weightPlan(state), list = exerciseGoals(), none = !w && !list.length;
    return `${top_("My goals")}${none ? `<p class="soft">Choose what you want to reach, like a body weight or 100 kg on the bench press. The app then tells you what to do each week to get there.</p>` : ""}
      ${w ? weightCard(w) : ""}${list.map(exerciseCard).join("")}
      <a class="btn ${none ? "" : "plain"}" href="#goalpick">Add an exercise goal</a>${w ? "" : `<a class="btn plain" href="#target/weight">Set a weight goal</a>`}
      ${list.length ? `<p class="soft gap">How long it takes is a careful guess: 0.5 to 1% stronger a week, depending on your level. Training, sleep and food make the difference.</p>` : ""}`;
  },
  goalpick() { return `${top_("Which exercise?")}${finder()}<div id="list">${exerciseList()}</div>`; },
  target(id) { return id === "weight" ? weightForm() : goalForm(exercise(id)); },

  recap(month) { return recapScreen(month); },
  photos() { return photosScreen(); },

  strength() {
    const all = Object.keys(LIFTS).map(id => [id, liftMax(state, id)]), total = all.every(([, m]) => m) ? all.reduce((t, [, m]) => t + m.max, 0) : 0;
    return `${top_("1-rep max")}<p class="soft">The weight you could probably lift once, worked out from your best set of the past 90 days. Sets of 1 to 6 reps give the best estimate.</p>
      ${total ? `<div class="facts"><div><small>Total of the three</small><b>${show(Math.round(total))} kg</b></div></div>` : ""}
      ${all.map(([id, m]) => `<section class="lift"><header>${photo(exercise(id), 1)}<span class="grow"><b>${LIFTS[id]}</b><small>${m ? `From ${setText("w", m.set)}, ${m.own ? "filled in by you" : day(m.start).toLowerCase()}` : "Not logged yet. Fill in a set."}</small></span>${m ? `<strong>${show(Math.round(m.max * 2) / 2)} kg</strong>` : ""}</header>
        ${m ? `<dl>${[3, 5, 8, 10].map(r => `<div><dt>${r} reps</dt><dd>${show(Math.floor(m.max / (1 + r / 30) / 2.5) * 2.5)}</dd></div>`).join("")}</dl>` : ""}
        <form class="weigh" data-form="lift" data-id="${id}"><input name="kg" inputmode="decimal" placeholder="kg" aria-label="${LIFTS[id]} kg" autocomplete="off"><span>×</span><input name="reps" inputmode="numeric" placeholder="reps" aria-label="${LIFTS[id]} reps" autocomplete="off"><button class="small">Save</button>${m?.own ? `<button type="button" class="textlink" data-do="lift-log" data-id="${id}">Remove</button>` : ""}</form></section>`).join("")}`;
  },

  calories() {
    const p = state.profile || {}, kg = latestWeight()?.kg, c = calories(p, kg), age = new Date().getFullYear() - p.born, round = n => show(Math.round(n / 10) * 10);
    const pick = (name, list, now) => `<div class="choices">${list.map(([v, l]) => `<button data-do="profile" data-k="${name}" data-v="${v}" aria-pressed="${String(now) === String(v)}">${l}</button>`).join("")}</div>`;
    return `${top_("Calories")}
      ${c ? `<div class="facts"><div><small>${p.aim && p.aim !== "keep" ? `To ${p.aim} weight` : "To keep your weight"}</small><b class="huge">${round(c.target)} kcal</b></div></div>
        <div class="facts"><div><small>To stay the same</small><b>${round(c.keep)}</b></div><div><small>At rest</small><b>${round(c.rest)}</b></div><div><small>Protein</small><b>${Math.round(c.protein[0])}–${Math.round(c.protein[1])} g</b></div></div>`
        : `<p class="soft">${age < 18 ? "This calculation only works for adults. While you're growing you need more, so ask a doctor or dietitian." : !kg ? "Log your body weight under Progress first, then fill in the rest here." : "Fill this in to see how much you need per day."}</p>`}
      <h2>Sex</h2>${pick("sex", [["m", "Male"], ["f", "Female"]], p.sex)}
      <form class="two" data-form="body"><label>Year of birth<input name="born" inputmode="numeric" value="${p.born || ""}" placeholder="2000" autocomplete="off" data-profile></label><label>Height in cm<input name="cm" inputmode="decimal" value="${p.cm || ""}" placeholder="180" autocomplete="off" data-profile></label></form>
      <h2>Goal</h2>${pick("aim", Object.entries(WEIGHT_AIMS), p.aim || "keep")}
      ${RATES[p.aim] ? `<h2>${WEIGHT_AIMS[p.aim]} per week</h2><div class="choices rates">${RATES[p.aim].map(r => { const o = calories({ ...p, rate: r }, kg); return `<button data-do="profile" data-k="rate" data-v="${r}" aria-pressed="${rateOf(p) === r}">${show(r)} kg${o ? `<small>${round(o.target)} kcal</small>` : ""}</button>`; }).join("")}</div>
      ${!c ? "" : `<p class="soft gap">${c.capped ? `${round(c.target)} kcal is the lowest the app advises, because it's what your body needs at rest. That gives about ${show(Math.round(Math.abs(c.perWeek) * 20) / 20)} kg per week. To lose faster, move more.` : `${round(Math.abs(c.target - c.keep))} kcal a day ${p.aim === "lose" ? "less" : "more"} than you use. That's about ${show(Math.round(rateOf(p) * 52 / 12 * 10) / 10)} kg per month.`}</p>`}` : ""}
      <h2>A normal week</h2>${pick("daily", DAILY, p.daily || 1.55)}
      <p class="soft gap">${kg ? `Uses your latest weight, ${show(kg)} kg. ` : ""}This is an estimate and can be 10% off. Follow your weight for a few weeks and adjust.</p>`;
  },

  settings() {
    return `${top_("Settings")}
      <h2>Automatic upload</h2>
      ${link ? `<p class="${needsYou() ? "warn" : "soft"}" role="status">${uploadText()}</p><button class="btn plain" data-do="sync">Upload now</button><button class="btn plain danger" data-do="unlink">Turn off or change key</button>`
        : `<p class="soft">Saves your log in your private GitHub repository after every workout. Your Mac gets it from there, and it is your backup.</p>
      <form class="stackform" data-form="link"><label>GitHub key<input name="key" type="password" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="btn">Turn on</button></form>`}
      <h2>Send as a file</h2><p class="soft">Shares your whole log as one file, for example with AirDrop to your Mac.</p>
      <button class="btn ${link ? "plain" : ""}" data-do="export">Send log</button><p class="soft">${state.sentAt ? `Last sent: ${day(state.sentAt)}` : "Not sent yet"}</p>
      <h2>Rest timer</h2><div class="choices">${[0, 60, 90, 120, 180].map(s => `<button data-do="rest" data-s="${s}" aria-pressed="${state.rest === s}">${s ? clock(s * 1000) : "Off"}</button>`).join("")}</div>
      <h2>Restore</h2><p class="soft">Adds the workouts from a log file. Nothing on this phone is lost.</p>
      <label class="btn plain">Choose file<input type="file" accept=".json,.txt,application/json,text/plain" data-import hidden></label>`;
  }
};

/* ---------- my goals ---------- */
const around = weeks => { const d = new Date(Date.now() + weeks * 7 * DAY); return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) }); };
const howLong = weeks => weeks > 104 ? "More than two years" : `About ${plural(weeks, "week")}, around ${around(weeks)}`;
const exerciseGoals = () => (state.profile?.targets || []).map(t => exercisePlan(state, t)).filter(Boolean);
const shareBar = (share, name) => `<i class="bar wide" role="img" aria-label="${name}, ${Math.round(share * 100)}% of the way"><i style="width:${Math.max(share ? 3 : 0, share * 100)}%;background:var(${share >= 1 ? "--done" : "--accent"})"></i></i>`;
const todo = (text, done, of) => `<li class="${done >= of ? "on" : ""}"><i>${done >= of ? icon(ICONS.check) : ""}</i><span>${text}</span>${of ? `<b aria-label="${Math.min(done, of)} of ${of} done">${Math.min(done, of)}/${of}</b>` : ""}</li>`;
const WEIGH_INS = 3;
function weightCard(p) {
  const kg = n => show(Math.round(n * 10) / 10), c = p.c, s = c && weightSteps(p), day1 = `Now ${kg(p.kg)} kg${p.reached ? "" : `, ${kg(p.left)} kg to ${p.aim}`}`;
  return `<section class="lift aimcard"><header><span class="photo mark">${icon(ICONS.scale)}</span><span class="grow"><b>${kg(p.g.kg)} kg</b><small>Body weight. ${day1}</small></span><button class="textlink" data-do="target-menu" data-id="weight" aria-label="More for your weight goal">More</button></header>
    ${shareBar(p.share, "Weight goal")}
    ${p.reached ? `<p class="won">You reached your weight!</p>${state.profile.aim !== "keep" ? `<button class="btn plain" data-do="profile" data-k="aim" data-v="keep">Set calories to keep this weight</button>` : ""}`
      : p.off ? `<p class="soft gap">Calories is not set to ${p.aim} weight, so there is no plan.</p><button class="btn plain" data-do="profile" data-k="aim" data-v="${p.aim}">Set it to ${p.aim}</button>`
      : !c ? `<p class="soft gap">Fill in your details to get a plan.</p><a class="btn plain" href="#calories">Fill in</a>`
      : `<small class="eta">${p.weeks ? howLong(p.weeks) + `, at ${show(Math.round(p.per * 20) / 20)} kg a week` : "At this pace you won't get there"}</small>
        <h3>This week</h3><ul class="todo">${todo(s.eat)}${todo(`Weigh yourself ${WEIGH_INS} times, in the morning`, p.weighed, WEIGH_INS)}</ul><p class="soft">${s.check}</p>`}</section>`;
}
function exerciseCard(p) {
  const { x, t } = p, where = p.routines.length ? `In ${p.routines.map(esc).join(", ")}` : "";
  return `<section class="lift aimcard"><header><a href="#ex/${x.id}">${photo(x, 1)}<span class="grow"><b>${targetText(x, t)}</b><small>${esc(x.name)}. ${p.best ? `Best now ${targetBest(p).replaceAll(" ", "\u00a0")}` : "Not done yet"}</small></span></a><button class="textlink" data-do="target-menu" data-id="${x.id}" aria-label="More for ${esc(x.name)}">More</button></header>
    ${shareBar(p.share, esc(x.name))}
    ${p.reached ? `<p class="won">Reached: ${day(p.reached).toLowerCase()}</p><a class="btn plain" href="#target/${x.id}">Set a higher goal</a>`
      : `${p.weeks ? `<small class="eta">${howLong(p.weeks)}</small>` : ""}
        <h3>This week</h3><ul class="todo">${todo(esc(p.text), p.done, p.best ? TIMES : 1)}</ul>
        ${where ? `<p class="soft">${where}</p>` : `<button class="btn plain" data-do="target-routine" data-id="${x.id}">Add to a routine</button>`}`}</section>`;
}
const goalsLine = () => { const n = exerciseGoals().length + (state.profile?.weightGoal ? 1 : 0); return n ? `${plural(n, "goal")}, with a plan for this week` : "For your weight or an exercise, with a plan per week"; };
const targetBest = p => p.x.kind === "c" ? targetText(p.x, p.t.km ? { km: p.best.km } : { min: p.best.min }) : setText(p.x.kind, p.best);
const aimLine = x => { const t = state.profile?.targets?.find(t => t.ex === x.id), p = t && exercisePlan(state, t); return !p || p.reached ? "" : `<b class="goal far">${p.ready ? "Ready for your goal: " : "My goal: "}${targetText(x, t).replaceAll(" ", "\u00a0")}</b>`; };
const exGoal = x => { if (x.custom && !findEx(state, x.id)) return ""; const t = state.profile?.targets?.find(t => t.ex === x.id); return t ? `<h2>Goal <a href="#targets">See plan</a></h2>${exerciseCard(exercisePlan(state, t))}` : `<a class="btn plain" href="#target/${x.id}">Set a goal</a>`; };
const TARGET_FIELDS = { w: [["kg", "kg", 600], ["reps", "reps", 50]], b: [["reps", "reps", 200]], t: [["sec", "seconds", 3600]], c: [["km", "km", 500], ["min", "or minutes", 1440]] };
// What is typed, or null when it isn't a goal yet
function readTarget(x, f) {
  const out = {};
  for (const [k, , most] of TARGET_FIELDS[x.kind]) {
    const v = readNumber(f[k].value), ok = v > 0 && v <= most && (["reps", "sec"].includes(k) ? Number.isInteger(v) : true);
    if (f[k].value.trim()) { f[k].classList.toggle("bad", !ok); if (!ok) return null; out[k] = v; } else { f[k].classList.remove("bad"); if (x.kind !== "c") return null; }
  }
  return Object.keys(out).length === (x.kind === "w" ? 2 : 1) ? out : null;
}
const alreadyDone = (x, goal) => sessions(state, x.id).some(s => s.sets.some(s => meets(x, goal, s)));
function targetNote(x, goal) {
  if (!goal) return x.kind === "c" ? "Fill in a distance or a time, not both." : "";
  if (alreadyDone(x, goal)) return "You've already done this. Aim a bit higher.";
  const best = bestNow(state, x, goal); if (!best) return "Do this exercise once, and the app can tell how long it takes.";
  const v = goalValue(x, goal, best), to = goalValue(x, goal, goal); if (v >= to) return "You look strong enough for this already. Try it in your next workout.";
  const weeks = weeksTo(x, paceOf(state, x, v), v, to);
  return `${howLong(weeks)}.${weeks > 26 ? " That's far away: a smaller goal first is easier to keep up." : ""}`;
}
function goalForm(x) {
  const t = (state.profile?.targets || []).find(t => t.ex === x.id), best = bestNow(state, x, t || (x.kind === "c" ? { km: 1 } : {})), some = ideas(state, x);
  return `${top_(t ? "Change goal" : "New goal")}<div class="row">${photo(x, 1).replace('class="photo', 'class="photo pic')}<span class="grow"><b>${esc(x.name)}</b><small>${best ? `Best now: ${setText(x.kind, best)}` : "Not done yet"}</small></span></div>
    <form class="stackform targetform" data-form="target" data-id="${x.id}"><div class="two">${TARGET_FIELDS[x.kind].map(([k, l]) => `<label>${cap(l)}<input name="${k}" inputmode="${["reps", "sec"].includes(k) ? "numeric" : "decimal"}" value="${t?.[k] ?? ""}" autocomplete="off" data-target></label>`).join("")}</div>
      ${some.length ? `<h2>Ideas</h2><div class="choices ideas">${some.map(i => `<button type="button" data-do="target-idea" data-goal='${JSON.stringify(i.goal)}'>${i.text}<small>${plural(i.weeks, "week")}</small></button>`).join("")}</div>` : ""}
      <p class="soft gap" id="wish" role="status">${t ? targetNote(x, t) : ""}</p><button class="btn">Save goal</button></form>
    ${t ? `<button class="btn plain danger" data-do="target-remove" data-id="${x.id}">Remove goal</button>` : ""}`;
}
let wish = { kg: null, rate: null };
function weightWish() {
  const p = state.profile || {}, now = weightNow(state), latest = latestWeight()?.kg, { kg } = wish, low = lowestHealthy(p.cm);
  if (kg == null) return { html: "" };
  if (!(kg >= 30 && kg <= 300)) return { html: `<p class="soft gap">Fill in a weight in kg.</p>` };
  if (Math.abs(kg - now) < .3) return { html: `<p class="soft gap">That's about your weight now. To stay there, set Calories to keep.</p>` };
  const aim = kg < now ? "lose" : "gain"; if (aim === "lose" && kg < low) return { html: `<p class="soft gap">For your height, less than ${low} kg is not a healthy weight. Choose ${low} kg or more.</p>` };
  const rate = RATES[aim].includes(wish.rate) ? wish.rate : rateOf({ aim, rate: p.rate }), to = r => calories({ ...p, aim, rate: r }, latest), c = to(rate), per = Math.abs(c.perWeek), weeks = per > .01 ? Math.ceil(Math.abs(kg - now) / per - 1e-9) : null;
  return { aim, rate, html: `<h2>${WEIGHT_AIMS[aim]} per week</h2><div class="choices rates">${RATES[aim].map(r => `<button type="button" data-do="wish-rate" data-v="${r}" aria-pressed="${r === rate}">${show(r)} kg<small>${show(Math.round(to(r).target / 10) * 10)} kcal</small></button>`).join("")}</div>
    <p class="soft gap">${weeks ? `${howLong(weeks)}.` : "At this pace you won't get there. Move more, or check your details under Calories."}${c.capped && weeks ? ` This is the least the app advises, so it gives about ${show(Math.round(per * 20) / 20)} kg a week.` : ""}</p>` };
}
function weightForm() {
  const g = state.profile?.weightGoal, now = weightNow(state);
  if (!now || !calories(state.profile, latestWeight()?.kg)) return `${top_("Weight goal")}<p class="soft">${state.profile?.born && new Date().getFullYear() - state.profile.born < 18 ? "Weight goals only work for adults. Ask a doctor or dietitian if you want to change your weight." : "Log your body weight under Progress and fill in your details under Calories first."}</p><a class="btn plain" href="#${now ? "calories" : "progress"}">${now ? "Open Calories" : "Open Progress"}</a>`;
  return `${top_("Weight goal")}<p class="soft">You weigh ${show(Math.round(now * 10) / 10)} kg now, on average over the past week.</p>
    <form class="stackform targetform" data-form="weight-goal"><label>I want to weigh, in kg<input name="kg" inputmode="decimal" value="${wish.kg ?? g?.kg ?? ""}" autocomplete="off" data-wish></label><div id="wish" role="status">${weightWish().html}</div><button class="btn">Save goal</button></form>
    ${g ? `<button class="btn plain danger" data-do="target-remove" data-id="weight">Remove goal</button>` : ""}`;
}
// On the first page: one line per goal, with what to do this week
function goalsBlock() {
  const w = weightPlan(state), list = exerciseGoals(); if (!w && !list.length) return "";
  const cell = (pic, name, line, done, of) => `<a class="cell" href="#targets"><span class="in">${pic}<span class="grow"><b>${name}</b><small>${line}</small></span></span>${done == null ? "" : done >= of ? `<span class="tally on" role="img" aria-label="Done for this week">${icon(ICONS.check)}</span>` : `<span class="tally" aria-label="${done} of ${of} done this week">${done}/${of}</span>`}</a>`;
  return `<h2 class="over">My Goals <a href="#targets">All</a></h2><div class="cells">
    ${w ? cell(`<span class="photo mark">${icon(ICONS.scale)}</span>`, `${show(Math.round(w.kg * 10) / 10)} → ${show(w.g.kg)} kg`, w.reached ? "Reached!" : w.c ? `${show(Math.round(w.c.target / 10) * 10)} kcal a day, weigh ${WEIGH_INS} times` : "Needs your details", w.reached || !w.c ? null : w.weighed, WEIGH_INS) : ""}
    ${list.map(p => cell(photo(p.x, 1), `${esc(p.x.name)}`, p.reached ? `${targetText(p.x, p.t)} reached!` : !p.best ? "Do it once to start" : p.x.kind === "c" ? `Up to ${targetText(p.x, p.step)} this week` : `Try ${setText(p.x.kind, p.step)}, goal ${targetText(p.x, p.t)}`, p.reached ? null : p.done, p.best ? TIMES : 1)).join("")}</div>`;
}
let plate = { kg: 60, gear: "barbell" };
const PLATE_LOOK = { 25: ["#d64541", 1], 20: ["#2f6bd6", 1], 15: ["#e8b92e", .86], 10: ["#2fa866", .72], 5: ["#e9edf2", .56], 2.5: ["#3a4352", .44], 1.25: ["#9aa5b5", .36] };
function plateResult(kg, bar, have) {
  const r = platesFor(kg, bar, have);
  if (!r) return `<p class="soft center">That is lighter than the bar (${bar} kg).</p>`;
  const count = [...new Set(r.plates)].map(p => `${r.plates.filter(q => q === p).length} × ${p} kg`);
  return `<div class="barbell" aria-hidden="true"><i class="sleeve"></i>${r.plates.map(p => `<i class="disc" style="background:${PLATE_LOOK[p][0]};height:${PLATE_LOOK[p][1] * 116}px;width:${p >= 10 ? 20 : 13}px"></i>`).join("")}<i class="end"></i></div>
    <p class="center plates-text">${count.length ? `<b>${count.join(" + ")}</b><br><span class="soft">on each side</span>` : `<b>Only the bar</b>`}</p>${r.rest ? `<p class="soft center">${show(r.rest)} kg short: that can't be made with your plates.</p>` : ""}`;
}
function calorieLine() { const c = calories(state.profile, latestWeight()?.kg); return c ? `${show(Math.round(c.target / 10) * 10)} kcal a day` : "What you need per day"; }
const monthOf = w => new Date(w.start).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const finder = () => `<input class="search" type="search" placeholder="Search" aria-label="Search exercises" value="${esc(query)}" data-search autocomplete="off">
  <div class="chips">${["", ...GROUPS].map(g => `<button data-do="group" data-g="${g}" aria-pressed="${group === g}">${g || "All"}</button>`).join("")}</div>`;
function exerciseList(picking) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = allExercises().filter(x => (!group || x.group === group) && words.every(w => [x.name, x.group, x.gear, ...(x.muscles || [])].join(" ").toLowerCase().includes(w)));
  if (!list.length) return `<p class="soft empty">Nothing found.</p>`;
  return `<div class="grid">${list.map(x => picking
    ? `<button class="tile" data-do="pick" data-id="${x.id}" aria-pressed="${picked.includes(x.id)}">${photo(x, 1)}<b>${esc(x.name)}</b></button>`
    : route()[0] === "goalpick" ? `<button class="tile" data-do="goal-for" data-id="${x.id}">${photo(x, 1)}<b>${esc(x.name)}</b></button>`
    : `<a class="tile" href="#ex/${x.id}">${photo(x, 1)}<b>${esc(x.name)}</b></a>`).join("")}</div>`;
}
function line(points, unit) {
  const W = 340, H = 130, vs = points.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), t0 = points[0].t, span = points.at(-1).t - t0 || 1;
  const xy = points.map(p => [10 + (p.t - t0) / span * (W - 20), hi === lo ? H / 2 : 30 + (hi - p.v) / (hi - lo) * (H - 60)]);
  // Each label sits on the side the line doesn't go
  const near = xy.filter(p => p[0] < 90), up = near.at(-1)[1] < xy[0][1] || xy[1][1] < xy[0][1], end = xy.at(-1)[1] <= xy.at(-2)[1];
  const say = v => `${show(Math.round(v * 10) / 10)} ${unit}`;
  return `<svg class="line" viewBox="0 0 ${W} ${H}" role="img" aria-label="From ${say(vs[0])} to ${say(vs.at(-1))}"><path d="M${xy.map(p => p.map(n => n.toFixed(1)).join(" ")).join("L")}"/>
    ${xy.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`).join("")}
    <text x="0" y="${xy[0][1] + (up ? 22 : -12)}">${say(vs[0])}</text><text x="${W}" y="${xy.at(-1)[1] + (end ? -12 : 22)}" text-anchor="end">${say(vs.at(-1))}</text></svg>`;
}

/* ---------- drawing ---------- */
let draft = null; // the routine being edited
const route = () => { const [name, id] = (location.hash.slice(1) || "home").split("/"); return screens[name] ? [name, id] : ["home"]; };
function render() {
  const [name, id] = route(), key = location.hash, y = key === lastRoute ? scrollY : 0;
  if (name === "routine" && (!draft || draft.key !== id)) {
    const r = state.routines.find(r => r.id === id);
    draft = r ? { ...structuredClone(r), key: id } : { id: newId(), key: id, name: "", items: [], isNew: true };
  }
  app.innerHTML = (notice ? `<p class="warn" role="alert">${notice}</p>` : "") + screens[name](id);
  app.className = name;
  const main = ["home", "exercises", "progress", "history"].includes(name);
  document.body.dataset.page = name;
  document.querySelectorAll("meta[name=theme-color]").forEach(m => { const dark = m.media.includes("dark"); m.content = name === "home" ? (dark ? "#000000" : "#f2f2f7") : dark ? "#111418" : "#ffffff"; });
  tabs.hidden = !main;
  if (main) tabs.innerHTML = [["home", "Workout"], ["exercises", "Exercises"], ["progress", "Progress"], ["history", "History"]].map(([k, l]) => { const dot = k === "progress" && k !== name && photoCard(); return `<a href="#${k}" ${k === name ? 'aria-current="page"' : ""} ${dot ? `class="dot" aria-label="${l}, time for your weekly photo"` : ""}>${icon(ICONS[k])}${l}</a>`; }).join("");
  scrollTo(0, y); lastRoute = key; drawRest(); move(); photosAfterRender();
}
addEventListener("hashchange", () => {
  const [name] = route();
  if (name !== "ex" && name !== "custom") { query = ""; group = ""; if (name !== "pick") picked = []; }
  if (name === "home") draft = null;
  if (name !== "target") wish = { kg: null, rate: null };
  render();
});

/* ---------- rest timer ---------- */
function drawRest() {
  const on = rest && route()[0] === "workout";
  restBar.hidden = !on;
  if (!on) return;
  if (!restBar.firstChild) restBar.innerHTML = `<i></i><button data-do="rest-add" data-s="-15" aria-label="15 seconds less">−15</button><b role="timer"></b><button data-do="rest-add" data-s="15" aria-label="15 seconds more">+15</button><button data-do="rest-stop">Skip</button>`;
  restBar.querySelector("b").textContent = clock(rest.until - Date.now());
  restBar.querySelector("i").style.transform = `scaleX(${Math.max(0, Math.min(1, (rest.until - Date.now()) / rest.total))})`;
}
function beep() {
  if (!sound) return;
  [0, .25].forEach(at => { const o = sound.createOscillator(), g = sound.createGain(); o.frequency.value = 880; g.gain.value = .15; o.connect(g).connect(sound.destination); o.start(sound.currentTime + at); o.stop(sound.currentTime + at + .15); });
  navigator.vibrate?.([200, 100, 200]);
}
setInterval(() => {
  const el = document.getElementById("elapsed");
  if (el && state.active) el.textContent = clock(Date.now() - state.active.start);
  if (!rest) return;
  if (Date.now() >= rest.until) { if (Date.now() - rest.until < 3000) beep(); rest = null; }
  drawRest();
}, 250);

/* ---------- actions ---------- */
const put = (list, r) => { r.updated = Date.now(); state[list] = [...state[list].filter(x => x.id !== r.id), r]; };
const remove = (list, id) => { state[list] = state[list].filter(x => x.id !== id); state.deleted[id] = Date.now(); };
const actions = {
  back,
  ...recapActions, ...photoActions,
  async "set-kind"({ n, i }) {
    n = +n; i = +i;
    const it = state.active.items[n], s = it.sets[i], above = it.sets[i - 1], nr = grouped(working(it.sets.slice(0, i + 1))).length;
    const v = await choose(s.warm ? "Warm-up" : s.drop ? `Set ${nr}, drop` : `Set ${nr}`, [(s.warm || s.drop) && ["set", "Normal set"], !s.warm && ["warm", "Warm-up"], !s.drop && above && !above.warm && ["drop", "Drop of the set above"], it.sets.length > 1 && ["gone", "Remove this set", "danger"]]);
    if (!v || state.active?.items[n] !== it) return;
    const after = it.sets[i + 1];
    if (v === "set") { delete s.warm; delete s.drop; }
    if (v === "drop") { delete s.warm; s.drop = true; }
    if (v === "warm") { delete s.drop; s.warm = true; }
    if (v === "gone") it.sets.splice(i, 1);
    if (after?.drop && (v === "warm" || (v === "gone" && !s.drop))) delete after.drop; // it lost the set it belonged to
    save(); render();
  },
  async "item-menu"({ n }) {
    n = +n;
    const it = state.active.items[n], x = exercise(it.ex), bar = ["barbell", "e-z curl bar"].includes(x.gear);
    const v = await choose(x.name, [bar && ["plates", "Which plates?"], n > 0 && !it.with && ["join", `Superset with ${exercise(state.active.items[n - 1].ex).name}`], it.with && ["part", "Take out of the superset"], ["gone", "Remove exercise", "danger"]]);
    if (state.active?.items[n] !== it) return;
    if (v === "plates") {
      const last = sessions(state, it.ex, state.active.start, state.active.id)[0]?.all, i = Math.max(0, it.sets.findIndex(s => !s.done));
      plate = { kg: it.sets[i]?.kg || (it.sets.length ? hint(last, it.sets, i, it.goal).kg : 0) || 60, gear: x.gear }; return go("plates");
    }
    if (v === "join") it.with = true;
    if (v === "part") { delete it.with; }
    if (v === "gone") return actions["drop-item"]({ n });
    if (v) { save(); render(); }
  },
  "goal-for"({ id }) { go("target/" + id, true); }, // takes the place of the list, so Back skips it
  "target-idea"({ goal }) { const f = app.querySelector("[data-form=target]"), g = JSON.parse(goal); for (const el of f.querySelectorAll("input")) el.value = g[el.name] ?? ""; showWish(f); },
  "wish-rate"({ v }) { wish.rate = +v; document.getElementById("wish").innerHTML = weightWish().html; },
  async "target-menu"({ id }) {
    const v = await choose(id === "weight" ? "Weight goal" : exercise(id).name, [["change", "Change goal"], id !== "weight" && ["routine", "Add to a routine"], ["gone", "Remove goal", "danger"]]);
    if (v === "change") go("target/" + id); if (v === "routine") actions["target-routine"]({ id }); if (v === "gone") actions["target-remove"]({ id });
  },
  async "target-remove"({ id }) {
    if (!await ask("Remove this goal? Your workouts and weights stay.", "Remove")) return;
    if (id === "weight") { setProfile({ weightGoal: null }); wish = { kg: null, rate: null }; } else setProfile({ targets: state.profile.targets.filter(t => t.ex !== id) });
    save(); if (route()[0] === "target") back(); else render();
  },
  async "target-routine"({ id }) {
    const free = state.routines.filter(r => !r.items.some(i => i.ex === id)); if (!free.length) { await ask("It's already in all your routines.", "OK", "Close"); return; }
    const v = await choose("Add 3 sets to", free.map(r => [r.id, r.name]));
    const to = state.routines.find(r => r.id === v); if (!to) return;
    to.items = [...to.items, { ex: id, sets: kindOf(state, id) === "c" ? 1 : 3 }]; to.updated = Date.now(); save(); render();
  },
  "make-rest"() { maker = { ...maker, parts: weekGoals(state).filter(g => g.left).map(g => g.part), plan: null }; go("make"); },
  "goal-step"({ p, d }) { const goals = { ...state.profile?.goals }, v = Math.max(0, Math.min(40, (goals[p] || 0) + +d)); if (v) goals[p] = v; else delete goals[p]; setProfile({ goals }); save(); render(); },
  async "goal-all"({ v }) { if (Object.keys(state.profile?.goals || {}).length && !await ask(+v ? "Replace your goals with 10 sets for every muscle?" : "Remove all goals?", +v ? "Replace" : "Remove")) return; setProfile({ goals: +v ? Object.fromEntries(Object.keys(PARTS).map(p => [p, +v])) : {} }); save(); render(); },
  "plate-step"({ d }) { plate.kg = Math.max(0, Math.round((plate.kg + +d) * 100) / 100); render(); },
  bar({ v }) { setProfile({ bars: { ...state.profile?.bars, [plate.gear]: +v } }); save(); render(); },
  "has-plate"({ v }) { const have = state.profile?.plates || PLATES; setProfile({ plates: PLATES.filter(p => p === +v ? !have.includes(p) : have.includes(p)) }); save(); render(); },
  "map-mode"({ v }) { mapMode = v; try { localStorage.setItem("gym-log-mode", v); } catch {} render(); },
  muscle({ m }) {
    app.querySelectorAll(".m").forEach(p => p.classList.toggle("on", p.dataset.m === m));
    const at = app.querySelector("[data-map]");
    if (!at) return;
    if (route()[0] === "progress" && mapMode === "Strength") { const r = ranks(state)?.[m]; at.innerHTML = r ? `<b>${cap(m)}: ${TIERS[r.tier][0]}</b>, stronger than ${r.percent}%<br>${esc(rankFrom(r))}` : `${cap(m)}: no tier yet`; return; }
    if (route()[0] === "home" || (route()[0] === "progress" && mapMode === "Goal")) { const p = partOf(m), g = weekGoals(state).find(g => g.part === p); at.textContent = g ? `${p}: ${show(g.done)} of ${g.goal} sets` : `${p}: no goal`; return; }
    const sets = muscleSets(state, route()[0] === "w" ? state.workouts.filter(w => w.id === route()[1]) : mapWorkouts())[m] || 0;
    at.textContent = `${cap(m)}: ${sets ? plural(sets, "set") : "not trained"}`;
  },
  span({ v }) { span = +v; try { localStorage.setItem("gym-log-map", v); } catch {} render(); },
  part({ v, m }) { const p = v || partOf(m); maker.parts = maker.parts.includes(p) ? maker.parts.filter(x => x !== p) : [...maker.parts, p]; render(); },
  aim({ v }) { maker.aim = v; render(); },
  size({ v }) { maker.size = v; render(); },
  plan() { maker.plan = makePlan(state, maker.parts, maker.aim, maker.size); render(); scrollTo(0, 0); },
  replan() { maker.plan = null; render(); scrollTo(0, 0); },
  swap({ n }) { maker.plan = swapLine(state, maker.plan, +n, maker.aim); render(); },
  unplan({ n }) { maker.plan = maker.plan.filter((_, i) => i !== +n); render(); },
  async "start-plan"() {
    if (state.active) { if (await ask(`${state.active.name} is still open.`, "Continue it")) go("workout"); return; }
    state.active = { id: newId(), name: maker.parts.slice(0, 3).join(" & "), start: Date.now(), items: maker.plan.map(({ ex, sets, goal: { why, ...goal } }) => ({ ex, goal, sets: emptySets(sessions(state, ex)[0]?.all, sets) })) };
    maker.plan = null; save(); go("workout", true);
  },
  async "keep-plan"() {
    put("routines", { id: newId(), name: maker.parts.slice(0, 3).join(" & ").slice(0, 30), items: maker.plan.map(({ ex, sets }) => ({ ex, sets })) });
    save(); await ask("Saved with your routines.", "OK", "Close");
  },
  profile({ k, v }) { setProfile({ [k]: ["daily", "rate"].includes(k) ? +v : v }); save(); render(); },
  "lift-log"({ id }) { const { [id]: _, ...lifts } = state.profile.lifts; setProfile({ lifts }); save(); render(); },
  async start({ id }) {
    if (state.active) {
      if (!await ask(`${state.active.name} is still open.`, "Continue it")) return;
      return go("workout");
    }
    const r = state.routines.find(r => r.id === id);
    state.active = { id: newId(), name: r?.name || "Workout", start: Date.now(), items: (r?.items || []).map(i => ({ ex: i.ex, sets: emptySets(sessions(state, i.ex)[0]?.all, i.sets), ...(i.with && { with: true }) })) };
    save(); go("workout");
  },
  tick({ n, i }, button) {
    const it = state.active.items[n], s = it.sets[i], x = exercise(it.ex);
    if (s.done) delete s.done;
    else {
      const h = hint(sessions(state, it.ex, state.active.start, state.active.id)[0]?.all, it.sets, +i, it.goal);
      for (const [k, , , needed] of FIELDS[x.kind]) {
        const input = app.querySelector(`input[data-n="${n}"][data-i="${i}"][data-k="${k}"]`);
        // Something typed that is not a number must not silently become last time's value
        if (input.value.trim() && s[k] == null) { input.classList.add("bad"); input.focus(); return; }
        if (s[k] == null && h[k] != null) s[k] = h[k];
        if (needed && (s[k] == null || (k !== "kg" && !(s[k] > 0)))) { save(); render(); app.querySelector(`input[data-n="${n}"][data-i="${i}"][data-k="${k}"]`).focus(); return; }
      }
      s.done = true;
      const next = it.sets[+i + 1]; // no rest before a drop that is already waiting
      const round = roundDone(state.active.items, +n, +i); // in a superset the next exercise comes first
      if (next?.drop && !next.done) rest = null;
      else if (!round.done) { rest = null; save(); render(); if (!state.active.editing) app.querySelector(`[data-item="${round.next}"]`).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); return; }
      else if (state.rest && !state.active.editing && x.kind !== "c") {
        rest = { until: Date.now() + state.rest * 1000, total: state.rest * 1000 };
        try { sound ||= new (window.AudioContext || window.webkitAudioContext)(); sound.resume(); } catch {}
      }
    }
    save(); render();
  },
  "add-set"({ n }) { state.active.items[n].sets.push({}); save(); render(); },
  // Behind the set you just did, and the rest timer stops, because a drop follows right away
  "add-drop"({ n }) {
    const sets = state.active.items[n].sets, groups = grouped(sets).filter(g => !g[0].warm), g = groups.findLast(g => g.some(s => s.done)) || groups.at(-1); if (!g) return;
    const i = sets.indexOf(g.at(-1)) + 1;
    sets.splice(i, 0, { drop: true }); rest = null; save(); render();
    if (!Object.keys(hint(sessions(state, state.active.items[n].ex, state.active.start, state.active.id)[0]?.all, sets, i)).length) app.querySelector(`input[data-n="${n}"][data-i="${i}"]`).focus();
  },
  async "drop-set"({ n }) {
    const sets = state.active.items[n].sets;
    if (sets.at(-1).done && !await ask("Remove the last one? It is already ticked.", "Remove")) return;
    sets.pop(); save(); render();
  },
  async "drop-item"({ n }) {
    const it = state.active.items[n];
    if (it.sets.some(s => s.done) && !await ask(`Remove ${exercise(it.ex).name} and its sets?`, "Remove")) return;
    state.active.items = keepItems(state.active.items, i => i !== it); save(); render();
  },
  async finish() {
    const a = state.active, items = keepItems(a.items.map(i => ({ ex: i.ex, sets: ticked(i.sets), ...(i.with && { with: true }) })), i => i.sets.length);
    if (!items.length) { await ask("Tick at least one set first.", "OK", "Close"); return; }
    const open = a.items.flatMap(i => i.sets).filter(s => !s.done && Object.values(s).some(v => typeof v === "number")).length;
    if (open && !await ask(`${plural(open, "filled-in set")} not ticked. Finish without ${open === 1 ? "it" : "them"}?`, "Finish anyway", "Go back")) return;
    const before = ranks(state), aimed = exerciseGoals().filter(p => !p.reached).map(p => p.x.id);
    put("workouts", { id: a.id, name: a.name, start: a.start, end: a.end || Date.now(), items, ...(a.note?.trim() && { note: a.note.trim() }) });
    const after = ranks(state), up = a.editing ? [] : promoted(before, after);
    state.active = null; rest = null; save(); go("w/" + a.id, true);
    const won = a.editing ? [] : exerciseGoals().filter(p => p.reached && aimed.includes(p.x.id));
    if (won.length) await ask(`Goal reached! ${won.map(p => `${p.x.name}, ${targetText(p.x, p.t)}`).join(". ")}.`, "Nice", "Close");
    if (up.length) await ask(`Tier up! ${up.map(m => `${cap(m)} is now ${TIERS[after[m].tier][0]}`).join(". ")}.`, "Nice", "Close");
  },
  async discard() {
    if (!await ask(state.active.editing ? "Drop your changes?" : "Discard this workout?", state.active.editing ? "Drop changes" : "Discard", "Keep going")) return;
    state.active = null; rest = null; save(); go("home", true);
  },
  async "edit-workout"({ id }) {
    if (state.active) { if (await ask(`Finish ${state.active.name} first.`, "Go to it")) go("workout"); return; }
    const w = structuredClone(state.workouts.find(w => w.id === id));
    w.items.forEach(i => i.sets.forEach(s => s.done = true));
    state.active = { ...w, editing: true }; save(); go("workout", true);
  },
  async "delete-workout"({ id }) { if (await ask("Delete this workout for good?", "Delete")) { remove("workouts", id); save(); back(); } },
  group({ g }) { group = g; render(); },
  pick({ id }) { picked = picked.includes(id) ? picked.filter(p => p !== id) : [...picked, id]; render(); },
  "add-picked"() {
    const to = route()[1];
    if (to === "workout" && state.active) { state.active.items.push(...picked.map(ex => ({ ex, sets: emptySets(sessions(state, ex)[0]?.all, grouped(sessions(state, ex)[0]?.sets).length || (kindOf(state, ex) === "c" ? 1 : 3)) }))); save(); }
    if (to === "routine" && draft) draft.items.push(...picked.map(ex => ({ ex, sets: kindOf(state, ex) === "c" ? 1 : 3 })));
    picked = []; back();
  },
  "r-less"({ n }) { draft.items[n].sets = Math.max(1, draft.items[n].sets - 1); render(); },
  "r-more"({ n }) { draft.items[n].sets = Math.min(12, draft.items[n].sets + 1); render(); },
  async "r-menu"({ n }) {
    n = +n;
    const it = draft.items[n], v = await choose(exercise(it.ex).name, [n > 0 && ["up", "Move up"], n > 0 && !it.with && ["join", `Superset with ${exercise(draft.items[n - 1].ex).name}`], it.with && ["part", "Take out of the superset"], ["gone", "Remove", "danger"]]);
    if (v === "up") { draft.items.splice(n - 1, 0, ...draft.items.splice(n, 1)); delete draft.items[0].with; }
    if (v === "join") it.with = true;
    if (v === "part") delete it.with;
    if (v === "gone") draft.items = keepItems(draft.items, i => i !== it);
    if (v) render();
  },
  async "save-routine"() {
    if (!draft.items.length) { await ask("Add at least one exercise first.", "OK", "Close"); return; }
    const { key, isNew, ...r } = draft, at = state.routines.findIndex(x => x.id === r.id);
    r.name = r.name.trim() || "Routine"; r.updated = Date.now();
    at < 0 ? state.routines.push(r) : state.routines[at] = r;
    save(); back();
  },
  async "delete-routine"() { if (await ask(`Delete ${draft.name}? Your workouts stay.`, "Delete")) { remove("routines", draft.id); save(); back(); } },
  async "delete-custom"({ id }) {
    const used = state.workouts.some(w => w.items.some(i => i.ex === id)) || state.routines.some(r => r.items.some(i => i.ex === id)) || state.active?.items.some(i => i.ex === id);
    if (used) { await ask("This exercise is used in a workout or routine, so it can't be deleted.", "OK", "Close"); return; }
    if (await ask("Delete this exercise?", "Delete")) { remove("custom", id); save(); back(); }
  },
  async sync() { delete link.error; delete link.sig; refresh(); await sync(true); },
  async unlink() { if (await ask("Turn off automatic upload? Your workouts stay on this phone and on GitHub.", "Turn off")) { link = null; saveLink(); render(); } },
  rest({ s }) { state.rest = +s; save(); render(); },
  "rest-add"({ s }) { rest.until += s * 1000; rest.total = Math.max(rest.total, rest.until - Date.now()); drawRest(); },
  "rest-stop"() { rest = null; drawRest(); },
  async export() {
    const text = exportText(state), name = `gym-log-${dateKey(Date.now())}`;
    const files = [new File([text], name + ".json", { type: "application/json" }), new File([text], name + ".txt", { type: "text/plain" })];
    const file = files.find(f => navigator.canShare?.({ files: [f] }));
    try {
      if (file) await navigator.share({ files: [file] });
      else { const a = document.createElement("a"); a.href = URL.createObjectURL(files[0]); a.download = files[0].name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
      state.sentAt = Date.now(); save(); render();
    } catch (e) { if (e.name !== "AbortError") await ask("Sharing didn't work. Try again.", "OK", "Close"); }
  }
};
const showWish = f => { const x = exercise(f.dataset.id); document.getElementById("wish").textContent = targetNote(x, readTarget(x, f)); };
document.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (b) actions[b.dataset.do](b.dataset, b); });
document.addEventListener("input", e => {
  const el = e.target, d = el.dataset;
  if (d.k) {
    const s = state.active.items[d.n].sets[d.i], v = readNumber(el.value);
    el.classList.toggle("bad", !!el.value.trim() && v == null);
    if (v == null) { delete s[d.k]; if (s.done) { delete s.done; app.querySelectorAll(`[data-n="${d.n}"][data-i="${d.i}"]`).forEach(x => x.classList.remove("ok")); } }
    else s[d.k] = d.k === "reps" || d.k === "sec" ? Math.round(v) : v;
    save();
  } else if ("note" in d) { state.active.note = el.value; save(); }
  else if ("plate" in d) { const v = readNumber(el.value); el.classList.toggle("bad", v == null); if (v != null) { plate.kg = v; document.getElementById("plates").innerHTML = plateResult(v, state.profile?.bars?.[plate.gear] ?? (plate.gear === "barbell" ? 20 : 10), state.profile?.plates || PLATES); } }
  else if ("target" in d) showWish(el.form);
  else if ("wish" in d) { const v = readNumber(el.value); el.classList.toggle("bad", !!el.value.trim() && v == null); wish.kg = v; document.getElementById("wish").innerHTML = weightWish().html; }
  else if ("routineName" in d) draft.name = el.value;
  else if ("search" in d) { query = el.value; document.getElementById("list").innerHTML = exerciseList(route()[0] === "pick"); }
});
document.addEventListener("change", async e => {
  if ("photo" in e.target.dataset) return photoInput(e.target);
  if ("profile" in e.target.dataset) {
    const { name, value } = e.target, n = readNumber(value), ok = name === "born" ? n >= 1900 && n <= new Date().getFullYear() : n >= 100 && n <= 250;
    e.target.classList.toggle("bad", !!value.trim() && !ok);
    if (ok || !value.trim()) { setProfile({ [name]: ok ? n : null }); save(); setTimeout(() => { if (!document.activeElement?.matches("input")) render(); }, 50); }
    return;
  }
  if (!("import" in e.target.dataset)) return;
  let d = null;
  try { d = JSON.parse(await e.target.files[0].text()); } catch {}
  if (!isLog(d)) { await ask("That is not a Gym Log file.", "OK", "Close"); return render(); }
  const before = state.workouts.length;
  state = merge(state, d); save();
  await ask(`${plural(Math.max(0, state.workouts.length - before), "workout")} added.`, "OK", "Close"); render();
});
document.addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.dataset.form === "weigh") {
    const kg = readNumber(v.kg);
    if (!(kg >= 20 && kg <= 400)) { f.kg.classList.add("bad"); f.kg.focus(); return; }
    put("weights", { id: "bw-" + dateKey(Date.now()), kg }); save(); render();
  }
  if (f.dataset.form === "target") {
    const x = exercise(f.dataset.id), goal = readTarget(x, f), old = state.profile?.targets?.find(t => t.ex === x.id);
    if (!goal || alreadyDone(x, goal)) { showWish(f); if (!goal && x.kind !== "c") document.getElementById("wish").textContent = `Fill in ${TARGET_FIELDS[x.kind].map(a => a[1]).join(" and ")}.`; (f.querySelector(".bad") || f.querySelector("input")).focus(); return; }
    const best = bestNow(state, x, goal), same = old && !!old.km === !!goal.km && !exercisePlan(state, old)?.reached; // a changed goal keeps its starting point
    const t = { ex: x.id, ...goal, from: same ? old.from : best ? goalValue(x, goal, best) : 0, start: same ? old.start : Date.now() };
    setProfile({ targets: old ? state.profile.targets.map(o => o === old ? t : o) : [...state.profile?.targets || [], t] }); save(); document.activeElement?.blur(); back();
  }
  if (f.dataset.form === "weight-goal") {
    wish.kg = readNumber(v.kg); const w = weightWish(), g = state.profile.weightGoal, now = weightNow(state);
    if (!w.aim) { document.getElementById("wish").innerHTML = w.html || `<p class="soft gap">Fill in a weight in kg.</p>`; f.kg.focus(); return; }
    const same = g && (g.kg < g.from) === (w.aim === "lose") && !weightPlan(state)?.reached && (wish.kg < g.from) === (w.aim === "lose");
    setProfile({ weightGoal: { kg: wish.kg, from: same ? g.from : Math.round(now * 10) / 10, start: same ? g.start : Date.now() }, aim: w.aim, rate: w.rate }); save(); document.activeElement?.blur(); back();
  }
  if (f.dataset.form === "body") document.activeElement?.blur();
  if (f.dataset.form === "lift") {
    const kg = readNumber(v.kg), reps = readNumber(v.reps), okKg = kg > 0 && kg <= 600, okReps = Number.isInteger(reps) && reps >= 1 && reps <= 20;
    f.kg.classList.toggle("bad", !okKg); f.reps.classList.toggle("bad", !okReps);
    if (!okKg || !okReps) { (okKg ? f.reps : f.kg).focus(); return; }
    setProfile({ lifts: { ...state.profile?.lifts, [f.dataset.id]: { kg, reps } } }); save(); render();
  }
  if (f.dataset.form === "link") {
    const key = v.key.trim(), button = f.querySelector("button");
    if (!key.startsWith("github_pat_")) { f.key.classList.add("bad"); ask(key.startsWith("ghp_") ? "That key opens your whole GitHub. Make a fine-grained one for gym-log-data only." : "That is not the right kind of key. It starts with github_pat_.", "OK", "Close"); return; }
    button.disabled = true; button.textContent = "Checking…";
    const before = state.workouts.length;
    syncLog({ key, get: () => state, set: s => { state = s; save(); }, fetch: (...a) => fetch(...a) }).then(async ({ sig, error }) => {
      if (error) { button.disabled = false; button.textContent = "Turn on"; await ask(error === "key" ? "GitHub doesn't accept this key. Copy it again." : error === "offline" ? "No connection. Try again when you're online." : error === "busy" ? "GitHub didn't answer properly. Try again in a minute." : PROBLEMS[error], "OK", "Close"); return; }
      link = { key, sig, at: Date.now() }; saveLink(); document.activeElement?.blur();
      if (route()[0] === "settings") render();
      if (state.workouts.length > before) await ask(`${plural(state.workouts.length - before, "workout")} restored from GitHub.`, "OK", "Close");
    });
  }
  if (f.dataset.form === "custom" && v.name.trim()) {
    const x = { id: "x-" + newId(), name: v.name.trim(), group: v.group, kind: v.kind, custom: true };
    put("custom", x); picked = [...picked, x.id]; save(); back();
  }
});

if (!location.hash) history.replaceState(null, "", "#home");
render();
sync(true);
addEventListener("online", () => sync());
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { sync(); lookForUpdate(); } });
navigator.storage?.persist?.();
// A new version starts by itself, but only on a main screen where nothing is being typed, uploaded or timed. Otherwise at the next chance.
let worker = null, newVersion = false;
function lookForUpdate() { worker?.update().catch(() => {}); startNew(); }
function startNew() {
  if (!newVersion || syncing || rest || !["home", "exercises", "progress", "history"].includes(route()[0]) || document.activeElement?.matches("input, textarea, select") || document.querySelector("dialog[open], .ph-busy")) return;
  newVersion = false; location.reload();
}
if ("serviceWorker" in navigator) {
  const first = !navigator.serviceWorker.controller; // the very first visit already has the newest files
  let seen = first;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (seen) { seen = false; return; } newVersion = true; startNew(); });
  navigator.serviceWorker.register("sw.js").then(r => { worker = r; }).catch(() => {});
  addEventListener("hashchange", startNew); setInterval(startNew, 5000);
}
// Keep the screen on during a workout
let lock = null;
const keepAwake = async () => { if (document.visibilityState === "visible" && state.active && !state.active.editing && route()[0] === "workout" && (!lock || lock.released)) try { lock = await navigator.wakeLock?.request("screen"); } catch {} else if (lock && route()[0] !== "workout") { lock.release(); lock = null; } };
addEventListener("hashchange", keepAwake); document.addEventListener("visibilitychange", keepAwake); keepAwake();
