// Keeps the log in one file in a private GitHub repository. No screen code here, so it can be tested on its own.
const REPO = "jeffmathieu/gym-log-data", FILE = "log.json", API = "https://api.github.com";

const sorted = list => (list || []).slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
// The same text for the same log, whatever the order of the records, so nothing is uploaded twice
const signature = d => JSON.stringify([d.rest, d.profile || null, Object.entries(d.deleted || {}).sort(([a], [b]) => a < b ? -1 : 1), ...LISTS.map(l => sorted(d[l]))]);
const toBase64 = text => { let s = ""; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
const fromBase64 = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), c => c.charCodeAt(0)));

// Reads the online log, merges it with this phone's, and uploads the result if that changed anything.
// Also adds new body weights that an iPhone Shortcut saved in the health folder.
// Returns { sig } when both are the same, or { error }: key, access, write, unreadable, busy or offline.
// get and set reach the live state, because sets can be ticked while this waits for the network.
const health = { seen: null };
async function syncLog({ key, get, set, fetch }) {
  const call = (path, more = {}) => fetch(`${API}/repos/${REPO}${path}`, { cache: "no-store", ...more, headers: { Accept: "application/vnd.github+json", ...more.headers, Authorization: "Bearer " + key } });
  try {
    for (let turn = 0; turn < 3; turn++) {
      let sha, remote = null;
      const r = await call("/contents/" + FILE);
      if (r.status === 401) return { error: "key" };
      if (r.status === 404) { // no file yet, or no access to the repository
        const repo = await call("");
        if (repo.status === 404) return { error: "access" };
        if (!repo.ok) return { error: "busy" };
      } else if (!r.ok) return { error: "busy" };
      else {
        const f = await r.json(); let text;
        sha = f.sha;
        if (f.encoding === "base64") text = fromBase64(f.content);
        else { // over 1 MB
          const raw = await call("/git/blobs/" + sha);
          if (!raw.ok) return { error: "busy" };
          text = fromBase64((await raw.json()).content);
        }
        try { remote = JSON.parse(text); } catch {}
        if (!isLog(remote)) return { error: "unreadable" }; // never overwrite something that is not understood
        const here = get(), next = merge(here, remote);
        if (!here.workouts.length && typeof remote.rest === "number") next.rest = remote.rest;
        if (signature(next) !== signature(here)) set(next);
      }
      if (!turn) {
        const dir = await call("/git/trees/HEAD:health"), newest = dir.ok && (await dir.json()).tree.filter(f => f.type === "blob" && f.path.endsWith(".txt")).map(f => [f.path, f.sha]).sort().at(-1);
        if (newest && newest[1] !== health.seen) {
          const file = await call("/git/blobs/" + newest[1]);
          if (file.ok) { const here = get(), next = addHealth(here, fromBase64((await file.json()).content)); if (next !== here) set(next); health.seen = newest[1]; }
        }
      }
      const now = get(), sig = signature(now);
      if (remote && signature(remote) === sig) return { sig };
      const w = await call("/contents/" + FILE, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Update log", content: toBase64(exportText(now)), ...(sha && { sha }) }) });
      if (w.ok) return { sig };
      if (w.status === 401) return { error: "key" };
      if (w.status === 403 || w.status === 404) return { error: "write" };
      if (w.status !== 409 && w.status !== 422) return { error: "busy" };
      // changed online in the meantime: read it again
    }
    return { error: "busy" };
  } catch { return { error: "offline" }; }
}

if (typeof module !== "undefined") Object.assign(module.exports, { syncLog, signature, health, toBase64, fromBase64 });
