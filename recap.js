// Month recap: the numbers, the screen and the picture to share. recapData and recapMonths use no screen code, so they can be tested on their own.
const rcKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const rcValid = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || "");
const rcRange = (month, add = 0) => { const [y, m] = month.split("-").map(Number); return [new Date(y, m - 1 + add, 1).getTime(), new Date(y, m + add, 1).getTime()]; };
const rcName = (month, year) => new Date(rcRange(month)[0]).toLocaleDateString("en-GB", { month: "long", ...(year && { year: "numeric" }) });
const recapMonths = state => [...new Set(state.workouts.map(w => rcKey(w.start)))].sort().reverse();

function recapData(state, month, now = Date.now()) {
  const within = ([from, to]) => state.workouts.filter(w => w.start >= from && w.start < to).sort((a, b) => a.start - b.start);
  const sums = list => {
    const found = list.flatMap(w => records(state, w).map(r => ({ ...r, id: w.id, start: w.start })));
    return { found, workouts: list.length, days: new Set(list.map(w => new Date(w.start).toDateString())).size,
      minutes: list.reduce((t, w) => t + (w.end > w.start ? Math.max(1, Math.round((w.end - w.start) / 6e4)) : 0), 0),
      sets: list.reduce((t, w) => t + setCount(w.items), 0), volume: list.reduce((t, w) => t + volume(state, w), 0), records: found.length };
  };
  const [from, to] = rcRange(month), list = within([from, to]), { found, ...total } = sums(list), { found: _, ...before } = sums(within(rcRange(month, -1)));

  // One record per exercise: the last one, which is also the best. The biggest steps forward are kept.
  const best = new Map();
  for (const r of found) {
    const value = score[kindOf(state, r.ex)][2], old = best.get(r.ex)?.old ?? Math.max(0, ...sessions(state, r.ex, r.start, r.id).flatMap(s => s.sets).map(value));
    best.set(r.ex, { ...r, old, gain: old ? value(r.set) / old : 1 });
  }
  const top = [...best.values()].sort((a, b) => b.gain - a.gain).slice(0, 5).sort((a, b) => a.start - b.start).map(({ old, ...r }) => r);

  const done = new Map();
  for (const w of list) for (const ex of new Set(w.items.map(i => i.ex))) {
    const n = setCount(w.items.filter(i => i.ex === ex)); if (!n) continue;
    const d = done.get(ex) || { ex, times: 0, sets: 0 }; d.times++; d.sets += n; done.set(ex, d);
  }
  const muscles = muscleSets(state, list);

  // Start: the last weight of the 31 days before, else the first one in the month
  const weights = state.weights.map(w => ({ kg: w.kg, t: new Date(w.id.slice(3) + "T12:00").getTime() })).filter(w => w.t < to).sort((a, b) => a.t - b.t);
  const inside = weights.filter(w => w.t >= from), start = weights.filter(w => w.t < from && w.t > from - 31 * 864e5).at(-1) || inside[0];

  // Both sides use the same body weight, so only lifting more can give a tier. Your own lifts have no date, so they are left out.
  const known = state.weights.filter(w => w.id.slice(3, 10) <= month), first = state.weights.slice().sort((a, b) => a.id < b.id ? -1 : 1)[0];
  const until = t => ({ ...state, weights: known.length ? known : first ? [first] : [], profile: { ...state.profile, lifts: {} }, workouts: state.workouts.filter(w => w.start < t) });
  const was = ranks(until(from), from), is = ranks(until(to), Math.max(from, Math.min(to, now)));

  return { month, ...total, before, top, exercises: [...done.values()].sort((a, b) => b.times - a.times || b.sets - a.sets).slice(0, 3),
    muscles, topMuscles: Object.entries(muscles).sort((a, b) => b[1] - a[1]).slice(0, 3), weight: inside.length ? { start: start.kg, end: inside.at(-1).kg } : null,
    up: promoted(was, is).map(m => ({ m, from: was[m].tier, to: is[m].tier })).sort((a, b) => b.to - a.to) };
}

/* ---------- screen ---------- */
const rcTime = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
const rcKg = n => `${show(Math.round(n))} kg`;
// "3 more than November"
const rcCompare = (now, old, name, text = show, less = "fewer") => { const d = Math.round(now) - Math.round(old); return d ? `${text(Math.abs(d))} ${d > 0 ? "more" : less} than ${name}` : `Same as ${name}`; };
const rcColor = (d, none) => { const most = Math.max(...Object.values(d.muscles), 0); return m => d.muscles[m] ? heat(d.muscles[m] / most) : none; };

function recapScreen(month) {
  const months = recapMonths(state);
  if (!months.length) return `${top_("Month recap")}<p class="soft empty">Finish a workout and your first recap shows up here.</p>`;
  if (!rcValid(month)) month = months[0];
  const older = months.find(m => m < month), newer = months.findLast(m => m > month);
  const step = (m, text) => m ? `<button class="textlink" data-do="recap-month" data-m="${m}">${text}</button>` : "<span></span>";
  const nav = `<nav class="rc-nav" aria-label="Other months">${step(older, older && `← ${rcName(older)}`)}${step(newer, newer && `${rcName(newer)} →`)}</nav>`;
  const head = top_(rcName(month, true)) + nav;
  if (!months.includes(month)) return `${head}<p class="soft empty">No workouts in ${rcName(month)}.</p>`;
  const d = recapData(state, month), b = d.before, last = rcName(rcKey(rcRange(month, -1)[0]));
  const num = (label, value, compare) => `<div class="rc-num"><small>${label}</small><b>${value}</b>${b.workouts ? `<small>${compare}</small>` : ""}</div>`;
  const row = (href, title, text) => `<a class="row" href="${href}"><span class="grow"><b>${title}</b><small>${text}</small></span></a>`;
  return `${head}
    ${month === rcKey(Date.now()) ? `<p class="soft">This month so far</p>` : ""}
    <div class="rc-nums">
      ${num("Workouts", show(d.workouts), rcCompare(d.workouts, b.workouts, last))}
      ${num("Training days", show(d.days), rcCompare(d.days, b.days, last))}
      ${num("Time", rcTime(d.minutes), rcCompare(d.minutes, b.minutes, last, rcTime, "less"))}
      ${num("Sets", show(d.sets), rcCompare(d.sets, b.sets, last))}
      ${num("Lifted", rcKg(d.volume), rcCompare(d.volume, b.volume, last, rcKg, "less"))}
      ${num("Records", show(d.records), rcCompare(d.records, b.records, last))}
    </div>
    ${b.workouts ? "" : `<p class="soft">No workouts in ${last} to compare with.</p>`}
    <button class="btn" data-do="recap-share" data-m="${month}">Share picture</button>
    ${d.up.length ? `<h2>Tier-ups</h2>${d.up.map(u => `<div class="row"><i class="rc-dot" style="background:${TIERS[u.to][1]}"></i><span class="grow"><b>${cap(u.m)}</b><small>${TIERS[u.from][0]} to ${TIERS[u.to][0]}</small></span></div>`).join("")}` : ""}
    ${d.top.length ? `<h2>${d.records > d.top.length ? "Best records" : "Records"}</h2>${d.top.map(r => row("#w/" + esc(r.id), esc(exercise(r.ex).name), `${setText(kindOf(state, r.ex), r.set)} · ${day(r.start)}`)).join("")}` : ""}
    ${d.topMuscles.length ? `<h2>Muscles</h2>${figure(rcColor(d, "var(--none)"), "Most trained: " + d.topMuscles.map(([m, n]) => `${cap(m)} ${show(n)}`).join(", "))}
      <p class="legend" aria-hidden="true">Low <i></i> High volume</p><ol class="rc-list">${d.topMuscles.map(([m, n]) => `<li><b>${cap(m)}</b> <small>${plural(n, "set")}</small></li>`).join("")}</ol>` : ""}
    ${d.exercises.length ? `<h2>Most done</h2>${d.exercises.map(x => row("#ex/" + esc(x.ex), esc(exercise(x.ex).name), `${plural(x.times, "workout")} · ${plural(x.sets, "set")}`)).join("")}` : ""}
    ${d.weight ? `<h2>Body weight</h2><p class="rc-weight"><b>${d.weight.start === d.weight.end ? "" : `${show(d.weight.start)} → `}${show(d.weight.end)} kg</b></p>` : ""}`;
}

// Only in the first week of a month, about the month before
function recapCard(now = Date.now()) {
  if (new Date(now).getDate() > 7) return "";
  const month = rcKey(rcRange(rcKey(now), -1)[0]), n = state.workouts.filter(w => rcKey(w.start) === month).length;
  return n ? `<a class="rc-card" href="#recap/${month}"><span class="grow"><b>Your ${rcName(month)} recap</b><small>${plural(n, "workout")}</small></span><span aria-hidden="true">→</span></a>` : "";
}

/* ---------- picture ---------- */
const RC_FONT = `ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
function recapPicture(d) {
  const canvas = document.createElement("canvas"); canvas.width = 1080; canvas.height = 1350;
  const c = canvas.getContext("2d"), ink = "#f2f5f8", soft = "#a1abb7", accent = "#86a8ff", left = 72, wide = 936;
  // Smaller letters until it fits, then cut off
  const text = (s, x, y, size, color, max, weight = 650, min = size) => {
    s = String(s); c.fillStyle = color;
    do c.font = `${weight} ${size}px ${RC_FONT}`; while (c.measureText(s).width > max && (size -= 2) >= min);
    if (c.measureText(s).width > max) { while (s && c.measureText(s + "…").width > max) s = s.slice(0, -1); s = s.trimEnd() + "…"; }
    c.fillText(s, x, y);
  };
  c.fillStyle = "#111418"; c.fillRect(0, 0, 1080, 1350);
  text(rcName(d.month, true), left, 128, 80, ink, wide, 700, 50);
  [[show(d.workouts), d.workouts === 1 ? "workout" : "workouts"], [rcTime(d.minutes), "training"], [show(d.sets), d.sets === 1 ? "set" : "sets"], [rcKg(d.volume), "lifted"]]
    .forEach(([n, label], i) => { const x = left + i * 238; text(n, x, 226, 40, ink, 220, 700, 24); text(label, x, 266, 28, soft, 216, 500); });

  const color = rcColor(d, "#46515f"), size = 1.38; // the figure is 208 × 452
  ["front", "back"].forEach((v, i) => {
    c.save(); c.translate(540 + (i ? 1 : -1) * 170, 312); c.scale(size, size); c.lineWidth = 1.2; c.strokeStyle = "#0d1013"; c.lineJoin = "round";
    for (const [m, x, y, ...p] of BODY[v]) { const path = new Path2D(`M${x} ${y}C${p.join(" ")}Z`); c.fillStyle = m ? color(m) : "#2a323c"; c.fill(path); c.stroke(path); }
    c.restore();
  });

  const column = (x, title, items) => {
    text(title, x, 1000, 30, accent, 440);
    items.slice(0, 3).forEach(([name, sub, dot], i) => {
      const y = 1048 + i * 84, at = dot ? x + 38 : x;
      if (dot) { c.fillStyle = dot; c.beginPath(); c.arc(x + 12, y - 11, 12, 0, 7); c.fill(); }
      text(name, at, y, 34, ink, 440 - (at - x)); text(sub, at, y + 34, 27, soft, 440 - (at - x), 500);
    });
  };
  if (d.records) column(left, plural(d.records, "record"), d.top.slice().sort((a, b) => b.gain - a.gain).map(r => [exercise(r.ex).name, setText(kindOf(state, r.ex), r.set)]));
  else if (d.exercises.length) column(left, "Most done", d.exercises.map(x => [exercise(x.ex).name, plural(x.sets, "set")]));
  if (d.up.length) column(576, plural(d.up.length, "tier-up"), d.up.map(u => [cap(u.m), `${TIERS[u.from][0]} to ${TIERS[u.to][0]}`, TIERS[u.to][1]]));
  else if (d.topMuscles.length) column(576, "Most trained", d.topMuscles.map(([m, n]) => [cap(m), plural(n, "set")]));
  c.textAlign = "center"; text("Gym Log", 540, 1318, 30, soft, wide);
  return canvas;
}
// Shares one file, or downloads it where sharing doesn't work. Also used by photos.js. Nothing async before share(), because Safari only allows it right after a tap.
async function shareOne(file) {
  try {
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
  } catch (e) { if (e.name !== "AbortError") await ask("Sharing didn't work. Try again.", "OK", "Close"); }
}
const recapActions = {
  "recap-month"({ m }) { go("recap/" + m, true); }, // replaces, so Back leaves the recap at once
  async "recap-share"({ m }) {
    let file;
    try {
      const bytes = Uint8Array.from(atob(recapPicture(recapData(state, m)).toDataURL("image/png").split(",")[1]), x => x.charCodeAt(0));
      file = new File([bytes], `gym-log-${m}.png`, { type: "image/png" });
    } catch { await ask("Making the picture didn't work. Try again.", "OK", "Close"); return; }
    await shareOne(file);
  }
};

if (typeof module !== "undefined") Object.assign(module.exports, { recapData, recapMonths, recapScreen, recapCard, recapActions, recapPicture, rcCompare, rcTime });
