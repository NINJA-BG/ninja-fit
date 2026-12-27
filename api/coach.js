// Vercel serverless function: AI coach. The Anthropic key stays on the server (env ANTHROPIC_API_KEY).
// Only signed-in users of this Firebase project can call it (Firebase ID token is verified).
import { createRemoteJWKSet, jwtVerify } from 'jose';

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const project = process.env.FIREBASE_PROJECT_ID, key = process.env.ANTHROPIC_API_KEY;
  if (!project || !key) return res.status(500).json({ error: 'ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY หรือ FIREBASE_PROJECT_ID ใน Vercel' });

  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  try {
    await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${project}`, audience: project });
  } catch {
    return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบใหม่' });
  }

  const prompt = req.body && req.body.prompt;
  if (typeof prompt !== 'string' || !prompt || prompt.length > 200000) return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง' });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 4000,
      system: 'Reply with one JSON object only, no prose or code fences. Never include passwords, keys or tokens.',
      messages: [{ role: 'user', content: prompt }]
    })
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) return res.status(502).json({ error: (j && j.error && j.error.message) || `AI error ${r.status}` });
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const m = text.match(/\{[\s\S]*\}/);
  try { return res.status(200).json(JSON.parse(m ? m[0] : text)); }
  catch { return res.status(502).json({ error: 'AI ตอบกลับในรูปแบบที่อ่านไม่ได้ ลองใหม่อีกครั้ง' }); }
}
