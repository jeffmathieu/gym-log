// Muscle map, workout maker, 1-rep max and calories. No screen code here, so it can be tested on its own.
// The sums for the map, the tiers, the 1-rep max and calories are also in Sources/Coach.swift: change both.
const PARTS = { // what you can choose → the muscles in the exercise list
  Chest: ["chest"], Back: ["lats", "middle back", "lower back", "traps"], Shoulders: ["shoulders"], Biceps: ["biceps"], Triceps: ["triceps"], Forearms: ["forearms"],
  Core: ["abdominals"], Quads: ["quadriceps"], Hamstrings: ["hamstrings"], Glutes: ["glutes", "abductors", "adductors"], Calves: ["calves"]
};
const partOf = muscle => Object.keys(PARTS).find(p => PARTS[p].includes(muscle));
// Your own exercises only have a group
const GROUP_MUSCLES = { Chest: ["chest"], Back: ["lats", "middle back"], Shoulders: ["shoulders"], Arms: ["biceps", "triceps"], Legs: ["quadriceps"], Core: ["abdominals"] };
const findEx = (state, id) => EXERCISES.find(x => x.id === id) || state.custom.find(x => x.id === id);

// Sets per muscle: a full set for what an exercise is for, half a set for what helps. A dropset is one set, cardio doesn't count.
function muscleSets(state, workouts) {
  const out = {};
  for (const w of workouts) for (const i of w.items) {
    const x = findEx(state, i.ex); if (!x || x.kind === "c") continue;
    const n = grouped(working(i.sets)).length, main = x.muscles || GROUP_MUSCLES[x.group] || [];
    for (const m of main) out[m] = (out[m] || 0) + n;
    for (const m of x.also || []) if (!main.includes(m)) out[m] = (out[m] || 0) + n / 2;
  }
  return out;
}
// Yellow, orange, red: 0 is the least, 1 the most
const HEAT = [[253, 240, 143], [240, 150, 74], [222, 79, 74]];
const heat = f => { const x = Math.max(0, Math.min(1, f)) * 2, i = Math.min(1, Math.floor(x)); return `rgb(${HEAT[i].map((v, k) => Math.round(v + (HEAT[i + 1][k] - v) * (x - i))).join(" ")})`; };

/* ---------- workout maker ---------- */
const AIMS = { Strength: { lo: 3, hi: 6, sets: 4 }, Muscle: { lo: 8, hi: 12, sets: 3 }, Endurance: { lo: 15, hi: 20, sets: 3 } };
const SIZES = { Short: 4, Normal: 6, Long: 8 };
const STAPLES = new Set(["bench-press", "incline-dumbbell-press", "dumbbell-bench-press", "cable-crossover", "pull-up", "lat-pulldown", "barbell-row", "seated-cable-row", "overhead-press", "dumbbell-shoulder-press", "lateral-raise", "face-pull",
  "barbell-curl", "dumbbell-curl", "hammer-curl", "rope-pushdown", "skull-crusher", "overhead-rope-extension", "squat", "leg-press", "leg-extension", "bulgarian-split-squat", "romanian-deadlift", "lying-leg-curl", "hip-thrust", "standing-calf-raise", "plank", "cable-crunch", "hanging-leg-raise", "wrist-curl"]);
const compound = x => (x.also || []).length >= 2;
const stepOf = (x, kg) => kg < 10 ? 1 : x.gear === "dumbbell" ? 2 : 2.5; // the smallest jump that usually exists

/* ---------- progress ---------- */
const rangeOf = reps => reps <= 6 ? [3, 6] : reps <= 12 ? [8, 12] : [12, 20];
// Three workouts in a row without beating what you did before, and not because you went lighter
function stuck(past, kind) {
  if (kind !== "w" || past.length < 4) return false;
  const top = past.map(s => Math.max(...s.sets.map(oneRepMax))), before = Math.max(...top.slice(3, 9)), last = top.slice(0, 3);
  return Math.max(...last) <= before * 1.005 && Math.min(...last) >= before * .95;
}
// What to do next time, from everything before `before` (or until now)
function advice(state, x, before = Infinity, skip = null) {
  const past = sessions(state, x.id, before, skip);
  if (!past.length || x.kind === "c") return null;
  const best = past[0].sets.reduce((a, b) => beats(x.kind, b, [a]) ? b : a);
  if (x.kind === "t") return { goal: { sec: best.sec + 5 }, why: "5 seconds more" };
  if (x.kind === "b") return { goal: { ...(best.kg && { kg: best.kg }), reps: best.reps + 1 }, why: "one rep more" };
  const step = stepOf(x, best.kg), [lo, hi] = rangeOf(best.reps);
  if (stuck(past, x.kind)) return { goal: { kg: Math.max(step, Math.floor(best.kg * .9 / step + 1e-9) * step), reps: best.reps }, why: "you've been stuck for 3 workouts, so go 10% lighter and build up again", stuck: true };
  return best.reps >= hi ? { goal: { kg: best.kg + step, reps: lo }, why: "more weight" } : { goal: { kg: best.kg, reps: best.reps + 1 }, why: "one rep more" };
}

/* ---------- weekly goals ---------- */
const mondayOf = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7).getTime(); };
// Sets per part: a full set if the exercise is for it, half if it only helps
function partSets(state, workouts) {
  const out = {};
  for (const w of workouts) for (const i of w.items) {
    const x = findEx(state, i.ex); if (!x || x.kind === "c") continue;
    const n = grouped(working(i.sets)).length, main = x.muscles || GROUP_MUSCLES[x.group] || [];
    for (const [p, muscles] of Object.entries(PARTS)) {
      const c = main.some(m => muscles.includes(m)) ? n : (x.also || []).some(m => muscles.includes(m)) ? n / 2 : 0;
      if (c) out[p] = (out[p] || 0) + c;
    }
  }
  return out;
}
// This week: per part with a goal, what is done and what is left
function weekGoals(state, now = Date.now()) {
  const done = partSets(state, state.workouts.filter(w => w.start >= mondayOf(now) && w.start <= now));
  return Object.keys(PARTS).filter(p => state.profile?.goals?.[p] > 0).map(p => ({ part: p, goal: state.profile.goals[p], done: done[p] || 0, left: Math.max(0, state.profile.goals[p] - (done[p] || 0)) }));
}

// The routine that fills most of what is left this week, and the parts it is for. Also in Sources/Goals.swift: change both.
// Not one you already did today. With no goals, or all of them reached, it is the one you did longest ago and parts is empty.
function nextRoutine(state, now = Date.now()) {
  const today = new Date(now).setHours(0, 0, 0, 0), goals = weekGoals(state, now), last = r => Math.max(0, ...state.workouts.filter(w => w.name === r.name && w.start <= now).map(w => w.start));
  const some = state.routines.filter(r => r.items.length), rested = some.filter(r => last(r) < today);
  const list = (rested.length ? rested : some).map(routine => {
    const gives = partSets(state, [{ items: routine.items.map(i => ({ ex: i.ex, sets: Array.from({ length: i.sets }, () => ({})) })) }]);
    return { routine, last: last(routine), fills: goals.reduce((n, g) => n + Math.min(g.left, gives[g.part] || 0), 0), parts: goals.filter(g => g.left && gives[g.part] >= 1.5).map(g => g.part) };
  });
  const best = list.reduce((a, b) => !a || b.fills > a.fills || (b.fills === a.fills && b.last < a.last) ? b : a, null);
  return best && { routine: best.routine, parts: best.fills ? best.parts : [] };
}

/* ---------- plates ---------- */
const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
// Plates for one side. rest is what can't be made, in kg on the bar.
function platesFor(kg, bar, have = PLATES) {
  let side = Math.round((kg - bar) / 2 * 1000), plates = [];
  if (side < 0) return null;
  for (const p of have.slice().sort((a, b) => b - a)) while (side >= p * 1000) { plates.push(p); side -= p * 1000; }
  return { plates, rest: side / 500 };
}

// What to aim for, from the last time you did it: one rep more, or a bit more weight once you reach the top of the range
function target(state, x, aim, now = Date.now()) {
  const { lo, hi } = AIMS[aim], last = sessions(state, x.id)[0], sets = last && grouped(last.sets).map(g => g[0]);
  if (x.kind === "t") { const s = sets ? Math.max(...sets.map(s => s.sec)) : 0; return s ? { sec: s + 5, why: `Last time ${s} s` } : { sec: 30, why: "First time" }; }
  if (!sets) return { reps: lo, why: x.kind === "w" ? `First time: pick a weight you can lift about ${lo + 2} times` : "First time" };
  const best = sets.reduce((a, b) => beats(x.kind, b, [a]) ? b : a), why = `Last time ${setText(x.kind, best)}`;
  if (x.kind === "b") return { ...(best.kg && { kg: best.kg }), reps: best.reps + 1, why };
  const weeks = (now - last.start) / 6048e5, max = oneRepMax(best), inRange = best.reps >= lo && best.reps <= hi;
  if (weeks < 6 && inRange && stuck(sessions(state, x.id), x.kind)) return { ...advice(state, x).goal, why: why + ", 3 times stuck, so lighter" };
  if (inRange && weeks < 6) return best.reps < hi ? { kg: best.kg, reps: best.reps + 1, why } : { kg: best.kg + stepOf(x, best.kg), reps: lo, why };
  // Other reps than last time, or a long break: work it out from the estimated 1-rep max, and start 10% lighter after a break
  const reps = Math.round((lo + hi) / 2), raw = max / (1 + reps / 30) * (weeks < 6 ? 1 : .9), step = stepOf(x, raw);
  return { kg: Math.max(step, Math.floor(raw / step + 1e-9) * step), reps, why: weeks < 6 ? why : why + `, ${Math.round(weeks)} weeks ago` };
}
function choices(state, part, not = []) {
  return [...EXERCISES, ...state.custom].filter(x => x.kind !== "c" && !not.includes(x.id) && (x.muscles || GROUP_MUSCLES[x.group] || []).some(m => PARTS[part].includes(m)));
}
function pickOne(state, part, not, first, random) {
  const recent = new Set(byDate(state).slice(0, 30).flatMap(w => w.items.map(i => i.ex)));
  const rate = x => (recent.has(x.id) ? 2.5 : 0) + (STAPLES.has(x.id) ? 1.5 : 0) + (compound(x) === first ? 1.5 : 0) + random() * 3;
  return choices(state, part, not).map(x => [rate(x), x]).sort((a, b) => b[0] - a[0])[0]?.[1];
}
const planLine = (state, x, part, aim) => ({ ex: x.id, part, sets: AIMS[aim].sets, goal: target(state, x, aim) });
function makePlan(state, parts, aim, size, random = Math.random) {
  const out = [], count = Math.max(SIZES[size], parts.length);
  for (let round = 0; out.length < count && round < 8; round++) for (const part of parts) {
    if (out.length >= count) break;
    const x = pickOne(state, part, out.map(l => l.ex), round === 0, random);
    if (x) out.push(planLine(state, x, part, aim));
  }
  return out.sort((a, b) => compound(findEx(state, b.ex)) - compound(findEx(state, a.ex))); // heavy ones first
}
function swapLine(state, plan, n, aim, random = Math.random) {
  const { ex, part } = plan[n], x = pickOne(state, part, plan.map(l => l.ex), compound(findEx(state, ex)), random);
  return x ? plan.with(n, planLine(state, x, part, aim)) : plan;
}
const goalText = g => g.sec ? `${g.sec} s` : g.kg ? `${g.reps} reps at ${show(g.kg)} kg` : `${g.reps} reps`;

/* ---------- 1-rep max ---------- */
const LIFTS = { squat: "Squat", "bench-press": "Bench press", deadlift: "Deadlift" };
// The best set of the past 90 days, or one you filled in yourself
function liftMax(state, id, now = Date.now()) {
  const own = state.profile?.lifts?.[id];
  if (own) return { max: oneRepMax(own), set: own, own: true };
  const all = sessions(state, id).filter(s => now - s.start < 90 * 864e5).flatMap(s => s.sets.map(set => ({ max: oneRepMax(set), set, start: s.start }))).filter(s => s.max > 0);
  return all.length ? all.reduce((a, b) => b.max > a.max ? b : a) : null;
}

/* ---------- tiers ---------- */
// How strong each muscle is next to other lifters of your sex and body weight. The limits are 5, 20, 50, 80 and 95% (see standards.js).
const TIERS = [["Bronze", "#b8733f"], ["Silver", "#9aabc2"], ["Gold", "#f0bf2c"], ["Diamond", "#4fc3f0"], ["Emerald", "#22b573"], ["Legend", "#e5484d"]];
const PERCENT = [0, 5, 20, 50, 80, 95];
const ALSO_RANKS = { deadlift: ["lower back"], "sumo-deadlift": ["lower back"], "romanian-deadlift": ["lower back", "glutes"], squat: ["glutes"] }; // clearly trained by these too
// 0 to 5: the whole part is the tier, the rest how far you are to the next one
function tierScore(v, limits) {
  const i = limits.filter(l => l <= v).length;
  return i === 0 ? v / limits[0] : i === 5 ? 5 : i + (v - limits[i - 1]) / (limits[i] - limits[i - 1]);
}
// Your best set per muscle in the past half year. null without your sex and body weight.
function ranks(state, now = Date.now()) {
  const sex = state.profile?.sex, kg = state.weights.reduce((a, w) => !a || w.id > a.id ? w : a, null)?.kg;
  if (!sex || !kg) return null;
  const out = {}, sets = [];
  for (const w of state.workouts) if (now - w.start < 182 * 864e5) for (const i of w.items) for (const s of working(i.sets)) sets.push([i.ex, s]);
  for (const [ex, s] of Object.entries(state.profile.lifts || {})) sets.push([ex, s]);
  for (const [ex, s] of sets) {
    const std = STANDARDS[ex], x = std && findEx(state, ex); if (!x || !(s.reps > 0)) continue;
    const reps = Math.min(s.reps, 15), limits = std[sex];
    // Extra weight on a pull-up counts as the reps you could do without it
    const v = std.reps ? (s.kg ? ((kg + s.kg) / kg * (1 + reps / 30) - 1) * 30 : s.reps) : oneRepMax({ kg: s.kg || 0, reps }) / kg;
    if (!(v > 0)) continue;
    const score = tierScore(v, limits), tier = Math.floor(score);
    for (const m of [...x.muscles, ...ALSO_RANKS[ex] || []]) if (!out[m] || score > out[m].score) {
      let next = null;
      if (tier < 5) {
        if (std.reps) next = `${Math.ceil(limits[tier])} reps`;
        else { const raw = limits[tier] * kg / (reps > 1 ? 1 + reps / 30 : 1), step = stepOf(x, raw); next = `${show(Math.ceil(raw / step - 1e-9) * step)} kg × ${reps}`; }
      }
      out[m] = { score, tier, percent: Math.round(tier === 5 ? 95 : PERCENT[tier] + (PERCENT[tier + 1] - PERCENT[tier]) * (score - tier)), ex, set: s, next };
    }
  }
  return out;
}
const overall = r => { const all = Object.values(r || {}); return all.length ? all.reduce((t, x) => t + x.score, 0) / all.length : null; };
// Muscles that went up a tier. A first tier doesn't count.
const promoted = (before, after) => Object.keys(after || {}).filter(m => before?.[m] && after[m].tier > before[m].tier);

/* ---------- calories ---------- */
const DAILY = [[1.2, "Mostly sitting, no sport"], [1.375, "Sport 1 to 3 times a week"], [1.55, "Sport 3 to 5 times a week"], [1.725, "Sport 6 to 7 times a week"]];
const WEIGHT_AIMS = { lose: "Lose", keep: "Keep", gain: "Gain" };
const RATES = { lose: [.25, .5, .75, 1], gain: [.1, .25, .5] }; // kg per week you can choose
const KG = 7700; // kcal in a kg of body weight, the usual estimate
const rateOf = p => !RATES[p?.aim] ? 0 : RATES[p.aim].includes(p.rate) ? p.rate : p.aim === "lose" ? .5 : .25;
// Mifflin-St Jeor, plus or minus what the chosen kg per week takes. The target never goes below what your body needs at rest.
function calories(p, kg, now = Date.now()) {
  const age = new Date(now).getFullYear() - p?.born;
  if (!(kg > 0) || !(p?.cm > 0) || !(age >= 18) || !p.sex) return null;
  const rest = 10 * kg + 6.25 * p.cm - 5 * age + (p.sex === "m" ? 5 : -161), keep = rest * (p.daily || 1.55);
  const wish = keep + (p.aim === "lose" ? -1 : 1) * rateOf(p) * KG / 7, target = Math.max(rest, wish);
  return { rest, keep, target, capped: wish < rest, perWeek: (target - keep) * 7 / KG, protein: [1.6 * kg, 2.2 * kg] };
}

/* ---------- weight from Apple Health ---------- */
// Lines like WEIGHT|2026-12-28T07:30:00+01:00|77,4 (the last one of a day counts). What you typed yourself or deleted stays as it is.
function addHealth(state, text) {
  const days = new Map();
  for (const line of text.split(/[\r\n]+/)) {
    const [kind, when, value] = line.split("|").map(s => s.trim());
    const kg = readNumber((value || "").replace(/\s*kg$/i, "")), t = Date.parse(when), key = /^\d{4}-\d\d-\d\d/.exec(when)?.[0];
    if (kind?.toUpperCase() !== "WEIGHT" || !key || !(kg > 20 && kg < 400) || Number.isNaN(t)) continue;
    if (!(days.get(key)?.t > t)) days.set(key, { t, kg: Math.round(kg * 10) / 10 });
  }
  let weights = state.weights;
  for (const [key, { t, kg }] of days) {
    const id = "bw-" + key, old = weights.find(w => w.id === id);
    if (old ? old.src !== "health" || old.kg === kg : state.deleted[id] >= t) continue;
    weights = [...weights.filter(w => w.id !== id), { id, kg, src: "health", updated: old ? Math.max(t, old.updated + 1) : t }];
  }
  return weights === state.weights ? state : { ...state, weights };
}

if (typeof module !== "undefined") Object.assign(module.exports, { PARTS, muscleSets, partSets, weekGoals, nextRoutine, mondayOf, stuck, advice, platesFor, PLATES, heat, AIMS, target, makePlan, swapLine, choices, liftMax, calories, rateOf, RATES, TIERS, tierScore, ranks, overall, promoted, addHealth, findEx });
