// GET /api/health — lets the app detect that a sync server exists.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    configured: Boolean(process.env.DATABASE_URL) && (process.env.APP_TOKEN || '').length >= 24,
  });
}
