import { vapid } from './_fb.js';
export default async function handler(req, res) {
  try { const { publicKey } = await vapid(); res.setHeader('Cache-Control', 'public, max-age=3600'); res.status(200).json({ publicKey }); }
  catch (e) { res.status(500).json({ error: e.message }); }
}
