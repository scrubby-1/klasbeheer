// Vercel Cron (zie vercel.json): roept één keer per dag een lege controle op in Supabase,
// zodat het gratis project niet gepauzeerd wordt. Er worden geen gegevens gelezen of teruggegeven.
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ ok: false });
    return;
  }
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_ANON_KEY || '';
  if (!url || !key) {
    res.status(500).json({ ok: false, error: 'SUPABASE_URL of SUPABASE_ANON_KEY ontbreekt' });
    return;
  }
  try {
    const r = await fetch(`${url}/rest/v1/rpc/klasbeheer_ping`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status });
  } catch {
    res.status(502).json({ ok: false });
  }
}
