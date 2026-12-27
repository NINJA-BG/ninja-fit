// Called every 30 minutes by .github/workflows/reminders.yml. Sends each reminder once, at the first run
// within 60 minutes after its time, in the device's own time zone. Safe to call more often.
import { admin, vapid } from './_fb.js';

const URL_OF = { weigh: '/#body', meal1: '/#nutrition', meal2: '/#nutrition', meal3: '/#nutrition', water: '/#nutrition', train: '/#workout', sleep: '/#dashboard', prog: '/#body' };

function local(tz, now) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour) * 60 + (+p.minute), dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
const toMin = t => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };

function due(p, now) {
  let L; try { L = local(p.tz || 'Asia/Bangkok', now); } catch { L = local('Asia/Bangkok', now); }
  const out = [];
  for (const [k, r] of Object.entries(p.reminders || {})) {
    if (!r || !r.on) continue;
    const times = k === 'water' ? Array.from({ length: 12 }, (_, i) => toMin(r.t) + i * 120).filter(m => m <= 20 * 60) : [toMin(r.t)];
    for (const m of times) {
      if (!(L.min >= m && L.min < m + 60)) continue;
      if (k === 'train' && Array.isArray(p.train) && !p.train.includes(L.dow)) continue;
      if (k === 'prog') { const d = Math.round((Date.parse(L.date) - Date.parse(p.startDate || L.date)) / 864e5); if (d <= 0 || d % 28) continue; }
      out.push({ key: `${k}-${L.date}-${m}`, title: 'NINJA FIT', body: r.l || k, url: URL_OF[k] || '/', tag: k });
    }
  }
  return out;
}

export default async function handler(req, res) {
  try {
    const { db } = admin(), { webpush } = await vapid(), now = new Date();
    const snap = await db.collectionGroup('push').get();
    let sent = 0, removed = 0;
    for (const d of snap.docs) {
      if (!d.ref.path.startsWith('ninjafit_users/')) continue;
      let p; try { p = JSON.parse(d.data().json); } catch { continue; }
      if (!p.sub || !p.sub.endpoint) continue;
      const mark = db.doc(`ninjafit_server/sent/devices/${d.ref.path.replace(/\//g, '_')}`);
      const done = new Set(((await mark.get()).data() || {}).keys || []);
      const list = due(p, now).filter(x => !done.has(x.key));
      if (!list.length) continue;
      try {
        for (const n of list) { await webpush.sendNotification(p.sub, JSON.stringify(n)); done.add(n.key); sent++; }
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await d.ref.delete(); await mark.delete(); removed++; continue; }
      }
      await mark.set({ keys: [...done].slice(-60), at: Date.now() });
    }
    res.status(200).json({ ok: true, devices: snap.size, sent, removed });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
