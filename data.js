// Everything that is stored, and the sums on it. No screen code here, so it can be tested on its own.
const GROUPS = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Cardio"];
const FIELDS = { // field, label, step for the keyboard, needed before a set can be ticked
  w: [["kg", "kg", "decimal", true], ["reps", "reps", "numeric", true]],
  b: [["kg", "+ kg", "decimal", false], ["reps", "reps", "numeric", true]],
  t: [["sec", "seconds", "numeric", true]],
  c: [["min", "minutes", "decimal", true], ["km", "km", "decimal", false]]
};
const LISTS = ["workouts", "routines", "custom", "weights"]; // every record in these has an id and an updated time
const routine = (id, name, ...items) => ({ id, name, updated: 0, items: items.map(([ex, sets]) => ({ ex, sets })) });
const freshState = () => ({
  app: "gym-log", version: 1, rest: 90, active: null, deleted: {}, sentAt: 0,
  workouts: [], custom: [], weights: [],
  routines: [
    routine("r-push", "Push", ["bench-press", 3], ["incline-dumbbell-press", 3], ["overhead-press", 3], ["lateral-raise", 3], ["rope-pushdown", 3]),
    routine("r-pull", "Pull", ["pull-up", 3], ["barbell-row", 3], ["seated-cable-row", 3], ["face-pull", 3], ["dumbbell-curl", 3]),
    routine("r-legs", "Legs", ["squat", 3], ["romanian-deadlift", 3], ["leg-press", 3], ["lying-leg-curl", 3], ["standing-calf-raise", 3]),
    routine("r-full", "Full body", ["squat", 3], ["bench-press", 3], ["lat-pulldown", 3], ["dumbbell-shoulder-press", 3], ["plank", 2])
  ]
});
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// "62,5" and "62.5" both work; anything else is empty
const readNumber = text => {
  const t = String(text).trim().replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Math.round(Number(t) * 100) / 100 : null;
};
const show = n => Number(n).toLocaleString("en-GB", { maximumFractionDigits: 2 });
const setText = (kind, s) =>
  kind === "w" ? `${show(s.kg || 0)} kg × ${s.reps}` :
  kind === "b" ? (s.kg ? `+${show(s.kg)} kg × ${s.reps}` : `${s.reps} reps`) :
  kind === "t" ? `${s.sec} s` : `${show(s.min)} min${s.km ? `, ${show(s.km)} km` : ""}`;

// Epley: the weight you could probably lift once
const oneRepMax = s => s.reps > 1 ? s.kg * (1 + s.reps / 30) : s.reps === 1 ? s.kg : 0;
const beats = (kind, s, old) => // is s better than every older set?
  kind === "w" ? old.every(o => oneRepMax(s) > oneRepMax(o) + 1e-9) :
  kind === "b" ? !old.some(o => (o.kg || 0) >= (s.kg || 0) && o.reps >= s.reps) :
  kind === "t" ? old.every(o => s.sec > o.sec) :
  s.km ? old.every(o => s.km > (o.km || 0)) : old.every(o => s.min > o.min);
const score = { w: ["Estimated 1-rep max", "kg", oneRepMax], b: ["Most reps in a set", "reps", s => s.reps], t: ["Longest set", "s", s => s.sec], c: ["Longest session", "min", s => s.min] };

const kindOf = (state, id) => (EXERCISES.find(x => x.id === id) || state.custom.find(x => x.id === id) || {}).kind || "w";
const byDate = state => state.workouts.slice().sort((a, b) => b.start - a.start);
// Past sessions of one exercise, newest first
const sessions = (state, ex, before = Infinity, skip = null) => byDate(state).filter(w => w.start < before && w.id !== skip)
  .map(w => ({ id: w.id, start: w.start, sets: w.items.filter(i => i.ex === ex).flatMap(i => i.sets) })).filter(s => s.sets.length);
const volume = (state, w) => w.items.reduce((t, i) => t + ("wb".includes(kindOf(state, i.ex)) ? i.sets.reduce((v, s) => v + (s.kg || 0) * (s.reps || 0), 0) : 0), 0);
// Sets in a workout that were a record at that moment. The first time you do an exercise doesn't count.
function records(state, w) {
  const out = [];
  for (const ex of new Set(w.items.map(i => i.ex))) {
    const kind = kindOf(state, ex), old = sessions(state, ex, w.start, w.id).flatMap(s => s.sets);
    if (!old.length) continue;
    const better = w.items.filter(i => i.ex === ex).flatMap(i => i.sets).filter(s => s.done !== false && beats(kind, s, old));
    if (better.length) out.push({ ex, set: better.reduce((a, b) => beats(kind, b, [a]) ? b : a) });
  }
  return out;
}

// What to suggest in an empty set: last time's same set, else the set above, else last time's final set
function hint(last, sets, i) {
  const above = i > 0 ? sets[i - 1] : null;
  return last?.[i] || (above && Object.values(above).some(v => typeof v === "number") ? above : null) || (i > 0 ? hint(last, sets, i - 1) : null) || {};
}

// Keeps the newest version of every record from both sides, and remembers what was deleted
function merge(a, b) {
  const out = { ...a, deleted: { ...a.deleted } };
  for (const [id, t] of Object.entries(b.deleted || {})) out.deleted[id] = Math.max(t, out.deleted[id] || 0);
  for (const list of LISTS) {
    const all = new Map();
    for (const r of [...(a[list] || []), ...(b[list] || [])]) if (!all.has(r.id) || r.updated > all.get(r.id).updated) all.set(r.id, r);
    out[list] = [...all.values()].filter(r => !(out.deleted[r.id] >= r.updated));
  }
  return out;
}
const isLog = d => !!d && d.app === "gym-log" && LISTS.every(l => Array.isArray(d[l]) && d[l].every(r => r && typeof r.id === "string" && typeof r.updated === "number"))
  && d.workouts.every(w => typeof w.start === "number" && Array.isArray(w.items) && w.items.every(i => typeof i.ex === "string" && Array.isArray(i.sets)))
  && d.routines.every(r => Array.isArray(r.items));
const exportText = state => { const { active, sentAt, ...rest } = state; return JSON.stringify({ ...rest, exportedAt: Date.now() }); };

if (typeof module !== "undefined") module.exports = { freshState, readNumber, setText, oneRepMax, beats, sessions, volume, records, hint, merge, isLog, exportText };
