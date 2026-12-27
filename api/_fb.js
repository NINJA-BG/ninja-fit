// Firebase Admin from env FIREBASE_SERVICE_ACCOUNT (the whole service-account JSON). Server only.
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export function admin() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('ยังไม่ได้ตั้งค่า FIREBASE_SERVICE_ACCOUNT ใน Vercel');
    initializeApp({ credential: cert(JSON.parse(raw)) });
  }
  return { db: getFirestore(), auth: getAuth() };
}

export async function uidFrom(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!t) return null;
  try { return (await admin().auth.verifyIdToken(t)).uid; } catch { return null; }
}

// VAPID keys are made once and kept in Firestore (server-only collection), so no extra secret is needed.
import webpush from 'web-push';
export async function vapid() {
  const { db } = admin(), ref = db.doc('ninjafit_server/vapid');
  let snap = await ref.get(), k = snap.exists ? snap.data() : null;
  if (!k) {
    k = webpush.generateVAPIDKeys();
    try { await ref.create(k); } catch { k = (await ref.get()).data(); }
  }
  webpush.setVapidDetails('mailto:ninja.basmile@gmail.com', k.publicKey, k.privateKey);
  return { webpush, publicKey: k.publicKey };
}
