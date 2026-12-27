import { admin, uidFrom, vapid } from './_fb.js';
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const uid = await uidFrom(req);
  if (!uid) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบใหม่' });
  try {
    const { db } = admin(), { webpush } = await vapid();
    const snap = await db.collection(`ninjafit_users/${uid}/push`).get();
    let sent = 0;
    for (const d of snap.docs) {
      let p; try { p = JSON.parse(d.data().json); } catch { continue; }
      try { await webpush.sendNotification(p.sub, JSON.stringify({ title: 'NINJA FIT', body: 'ทดสอบการแจ้งเตือน ใช้งานได้แล้ว', url: '/#settings', tag: 'test' })); sent++; }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await d.ref.delete(); }
    }
    res.status(200).json({ sent });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
