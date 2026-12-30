// Progress photos. They live only in IndexedDB on this phone: never in the log, the upload or an export.
// Store "photos": { id, t }. Store "files": the picture as { buf, type } under its id, and a small one under id + "-s".
let phIndex = null, phFailed = false, phPair = [], phCut = 50, phDrag = null, phNeed = new Set();
const phUrls = new Map(), phLoading = new Set(); // what is on the screen now: key → { url, blob }

/* ---------- small sums, tested on their own ---------- */
const phDays = (a, b) => Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / 864e5); // calendar days from a to b
// The file's date if it can be right. A photo from the camera is from just now anyway.
const phDate = (ms, now = Date.now()) => ms > Date.UTC(2005, 0, 1) && ms <= now ? ms : now;
const phFit = (w, h, max) => { const f = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))]; };
const phDue = (photos, { on = true, until = 0 } = {}, now = Date.now()) => on && now >= until && !photos.some(p => phDays(p.t, now) < 7);
// The body weight of that day, or the closest one within 7 days
function phWeight(weights, t) {
  const all = weights.map(w => ({ kg: w.kg, t: new Date(w.id.slice(3) + "T12:00").getTime() })).map(w => ({ ...w, days: Math.abs(phDays(w.t, t)) })).filter(w => w.days <= 7);
  return all.length ? all.reduce((a, b) => b.days < a.days ? b : a) : null;
}
// Oldest and newest, unless you chose others that still exist
function phChosen(photos, pair) {
  const has = id => photos.some(p => p.id === id), old = photos.at(-1)?.id, recent = photos[0]?.id;
  let [a, b] = [has(pair[0]) ? pair[0] : old, has(pair[1]) ? pair[1] : recent];
  if (a === b) has(pair[0]) ? b = photos.find(p => p.id !== a)?.id : a = photos.findLast(p => p.id !== b)?.id;
  return [a, b];
}

/* ---------- storage ---------- */
const phOpen = () => new Promise((ok, no) => {
  const r = indexedDB.open("gym-log-photos", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("photos", { keyPath: "id" }); r.result.createObjectStore("files"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
// Opens again every time, because iOS can drop an open connection while the app is in the background. work returns requests; you get their results.
async function phStore(mode, work) {
  const db = await phOpen();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction(["photos", "files"], mode); let asked = [];
      tx.oncomplete = () => ok(asked.map(r => r.result)); tx.onabort = () => no(tx.error || new Error("aborted"));
      asked = work(tx.objectStore("photos"), tx.objectStore("files"));
    });
  } finally { db.close(); }
}
const PH_SET = "gym-log-photo-reminder"; // { on, until }
let phReminder = {};
const phRemind = change => { phReminder = { ...phReminder, ...change }; try { localStorage.setItem(PH_SET, JSON.stringify(phReminder)); } catch {} };
const phDraw = () => { if (["home", "progress", "photos"].includes(route()[0]) && !document.activeElement?.matches("input:not([type=file]), textarea, select") && !document.querySelector("dialog[open]")) render(); };
async function phLoad() {
  try { phReminder = JSON.parse(localStorage.getItem(PH_SET)) || {}; } catch {}
  try { phIndex = (await phStore("readonly", photos => [photos.getAll()]))[0].sort((a, b) => b.t - a.t); phFailed = false; } catch { phFailed = true; }
  phDraw();
}

/* ---------- a new photo ---------- */
const phRead = file => new Promise((ok, no) => {
  const img = new Image(), url = URL.createObjectURL(file), stop = f => () => { f(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  img.onload = stop(() => img.naturalWidth ? ok(img) : no(new Error("unreadable"))); img.onerror = stop(() => no(new Error("unreadable"))); img.src = url;
});
// The browser turns the picture upright by itself when it draws an <img>
function phShrink(img, max, quality) {
  const canvas = document.createElement("canvas"); [canvas.width, canvas.height] = phFit(img.naturalWidth, img.naturalHeight, max);
  const c = canvas.getContext("2d"); c.imageSmoothingQuality = "high"; c.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, no) => canvas.toBlob(b => { canvas.width = canvas.height = 0; b ? ok(b.arrayBuffer()) : no(new Error("unreadable")); }, "image/jpeg", quality));
}
async function photoInput(input) {
  const file = input.files?.[0], label = input.closest("label"); if (!file) return;
  input.disabled = true; label?.classList.add("ph-busy");
  try {
    const img = await phRead(file), big = await phShrink(img, 1400, .85), little = await phShrink(img, 400, .8), p = { id: newId(), t: phDate(file.lastModified) };
    await phStore("readwrite", (photos, files) => [photos.put(p), files.put({ buf: big, type: "image/jpeg" }, p.id), files.put({ buf: little, type: "image/jpeg" }, p.id + "-s")]);
    if (phIndex) phIndex = [p, ...phIndex].sort((a, b) => b.t - a.t); else await phLoad();
    phDraw();
    if (route()[0] === "progress" && await ask("Photo saved on this phone.", "See my photos", "Close")) go("photos");
  } catch (e) {
    input.disabled = false; input.value = ""; label?.classList.remove("ph-busy");
    await ask(e?.name === "QuotaExceededError" ? "This phone has no space left for the photo. Free up some space and try again."
      : e?.message === "unreadable" ? "This photo can't be opened. Choose another one, or take a new one." : "The photo wasn't saved. Close the app, open it again and retry.", "OK", "Close");
  }
}

/* ---------- screens ---------- */
const phAdd = (text, look = "") => `<label class="btn ${look}">${text}<input type="file" accept="image/*" data-photo hidden></label>`;
const phImg = (key, alt = "") => `<img data-ph="${esc(key)}" alt="${esc(alt)}" draggable="false">`;
const phKg = t => { const w = phWeight(state.weights, t); return w ? `${show(w.kg)} kg` : ""; };
const phLabel = p => { const twin = phIndex.some(q => q !== p && phDays(q.t, p.t) === 0); return day(p.t) + (twin ? `, ${new Date(p.t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""); };

function photoCard() {
  if (!phIndex || !phDue(phIndex, phReminder)) return "";
  return `<section class="ph-card"><b>Time for your weekly progress photo</b><small>Same spot, same light. It stays on this phone.</small>
    <div class="ph-pair">${phAdd("Add photo")}<button class="btn plain" data-do="photo-later">Not now</button></div></section>`;
}
function photosScreen() {
  const id = route()[1];
  if (!phIndex) return `${top_("Progress photos")}<p class="soft empty">${phFailed ? "Your photos can't be opened right now. Close the app and open it again." : "Loading…"}</p>`;
  if (id === "compare" && phIndex.length > 1) return phCompare();
  if (id && id !== "compare") return phOne(phIndex.find(p => p.id === id));
  return `${top_("Progress photos", phIndex.length > 1 ? `<a class="textlink" href="#photos/compare">Compare</a>` : "")}
    ${phAdd("Add photo")}
    <p class="soft ph-gap">Your photos stay on this phone. They are never uploaded and are not in your log file. If you delete the app, the photos are gone too, so save the ones you want to keep.</p>
    ${phIndex.length ? `<div class="grid">${phIndex.map(p => `<a class="ph-tile" href="#photos/${esc(p.id)}">${phImg(p.id + "-s")}<b>${phLabel(p)}</b><small>${phKg(p.t)}</small></a>`).join("")}</div>`
      : `<p class="soft empty">No photos yet. Add one each week to see the change.</p>`}
    <h2>Weekly reminder</h2><div class="choices">${[["on", "On"], ["off", "Off"]].map(([v, l]) => `<button data-do="photo-remind" data-v="${v}" aria-pressed="${(phReminder.on !== false) === (v === "on")}">${l}</button>`).join("")}</div>
    <p class="soft ph-gap">Shows under Progress when your last photo is a week old.</p>`;
}
function phOne(p) {
  if (!p) return `${top_("Photo")}<p class="soft empty">This photo was deleted.</p>`;
  const w = phWeight(state.weights, p.t);
  return `${top_(phLabel(p))}<div class="ph-big">${phImg(p.id, `Progress photo, ${phLabel(p)}`)}</div>
    ${w ? `<p class="soft ph-gap">${show(w.kg)} kg${w.days ? `, weighed on ${new Date(w.t).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}</p>` : ""}
    <button class="btn" data-do="photo-share" data-id="${esc(p.id)}">Save or share</button>
    <button class="btn plain danger" data-do="photo-delete" data-id="${esc(p.id)}">Delete photo</button>`;
}
function phCompare() {
  const ids = phPair = phChosen(phIndex, phPair), [a, b] = ids.map(id => phIndex.find(p => p.id === id));
  const pick = (n, name) => `<label>${name}<select data-ph-pick="${n}">${phIndex.map(p => `<option value="${esc(p.id)}" ${p.id === ids[n] ? "selected" : ""}>${phLabel(p)}</option>`).join("")}</select><small>${phKg([a, b][n].t)}</small></label>`;
  return `${top_("Compare")}<div class="ph-stage" style="--cut:${phCut}%">
      <input class="ph-range" type="range" min="0" max="100" value="${phCut}" aria-label="Divider: how much of the first photo you see">
      ${phImg(b.id, `Second photo, ${phLabel(b)}`)}<div class="ph-over">${phImg(a.id, `First photo, ${phLabel(a)}`)}</div><i class="ph-line" aria-hidden="true"></i></div>
    <p class="soft center ph-gap">Drag the line to compare</p>
    <div class="ph-pair ph-picks">${pick(0, "First")}${pick(1, "Second")}</div>`;
}

/* ---------- pictures on the screen ---------- */
const phFetch = async keys => (await phStore("readonly", (_, files) => keys.map(k => files.get(k)))).map(f => f ? new Blob([f.buf], { type: f.type }) : null);
const phShow = key => document.querySelectorAll("img[data-ph]").forEach(img => { if (img.dataset.ph === key && phUrls.has(key)) img.src = phUrls.get(key).url; });
async function photosAfterRender() {
  phNeed = new Set([...document.querySelectorAll("img[data-ph]")].map(img => img.dataset.ph));
  for (const [key, { url }] of phUrls) if (!phNeed.has(key)) { URL.revokeObjectURL(url); phUrls.delete(key); }
  phUrls.forEach((_, key) => phShow(key));
  const keys = [...phNeed].filter(k => !phUrls.has(k) && !phLoading.has(k)); if (!keys.length) return;
  keys.forEach(k => phLoading.add(k));
  let blobs = [];
  try { blobs = await phFetch(keys); } catch {}
  keys.forEach((key, i) => {
    phLoading.delete(key);
    if (blobs[i] && phNeed.has(key)) { phUrls.set(key, { url: URL.createObjectURL(blobs[i]), blob: blobs[i] }); phShow(key); }
  });
}

/* ---------- actions ---------- */
const photoActions = {
  "photo-later"() { phRemind({ until: new Date(new Date().setHours(0, 0, 0, 0)).setDate(new Date().getDate() + 7) }); render(); },
  "photo-remind"({ v }) { phRemind({ on: v === "on", until: 0 }); render(); },
  async "photo-share"({ id }) {
    const p = phIndex.find(p => p.id === id); let blob = phUrls.get(id)?.blob; // already in memory, so share() comes right after the tap
    if (!blob) try { [blob] = await phFetch([id]); } catch {}
    if (!p || !blob) { await ask("This photo can't be opened right now. Try again.", "OK", "Close"); return; }
    await shareOne(new File([blob], `progress-${dateKey(p.t)}.jpg`, { type: blob.type }));
  },
  async "photo-delete"({ id }) {
    if (!await ask("Delete this photo? You can't get it back.", "Delete")) return;
    try { await phStore("readwrite", (photos, files) => [photos.delete(id), files.delete(id), files.delete(id + "-s")]); }
    catch { await ask("The photo wasn't deleted. Try again.", "OK", "Close"); return; }
    phIndex = phIndex.filter(p => p.id !== id); back();
  }
};
function phMove(x) {
  const r = phDrag.getBoundingClientRect(); phCut = Math.round(Math.max(0, Math.min(1, (x - r.left) / r.width)) * 100);
  phDrag.style.setProperty("--cut", phCut + "%"); phDrag.querySelector(".ph-range").value = phCut;
}
if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", phLoad); // by then app.js has run
  document.addEventListener("pointerdown", e => { const s = e.target.closest?.(".ph-stage"); if (s && e.isPrimary) { phDrag = s; try { s.setPointerCapture(e.pointerId); } catch {} phMove(e.clientX); } });
  document.addEventListener("pointermove", e => { if (phDrag && e.isPrimary) phMove(e.clientX); });
  for (const end of ["pointerup", "pointercancel"]) document.addEventListener(end, () => { phDrag = null; });
  document.addEventListener("input", e => { if (e.target.matches(".ph-range")) { phCut = +e.target.value; e.target.closest(".ph-stage").style.setProperty("--cut", phCut + "%"); } });
  document.addEventListener("change", e => {
    const n = e.target.dataset?.phPick; if (n == null) return;
    // Choosing the photo that is already on the other side swaps them
    const next = phPair.slice(); if (next[1 - n] === e.target.value) next[1 - n] = next[n]; next[n] = e.target.value; phPair = next;
    render(); document.querySelector(`[data-ph-pick="${n}"]`)?.focus({ preventScroll: true });
  });
}

if (typeof module !== "undefined") Object.assign(module.exports, { phDays, phDate, phFit, phDue, phWeight, phChosen });
