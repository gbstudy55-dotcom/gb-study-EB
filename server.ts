import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  fetchCourseDetails,
  fetchCourses,
  getEducationBabaIcon,
  isAllowedImageUrl,
  requestOtp,
  verifyOtp,
  verifySessionToken,
} from './server/educationBabaAdapter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const rateBuckets = new Map<string, number[]>();
function allowRate(ip: string, key: string, maxPerMin: number): boolean {
  const bucketKey = `${ip}:${key}`;
  const now = Date.now();
  const list = (rateBuckets.get(bucketKey) || []).filter((t) => now - t < 60_000);
  if (list.length >= maxPerMin) return false;
  list.push(now);
  rateBuckets.set(bucketKey, list);
  return true;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.get('/api/icon', async (_req, res) => {
    const icon = await getEducationBabaIcon();
    if (!icon) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', icon.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(icon.data);
  });

  app.get('/api/image', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!isAllowedImageUrl(rawUrl)) {
      res.status(400).end('Invalid image URL');
      return;
    }
    try {
      const up = await fetch(rawUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!up.ok) {
        res.status(404).end();
        return;
      }
      const ct = String(up.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!ct.startsWith('image/') || ct === 'image/svg+xml') {
        res.status(400).end();
        return;
      }
      const buf = Buffer.from(await up.arrayBuffer());
      if (buf.length > 4 * 1024 * 1024) {
        res.status(413).end();
        return;
      }
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  app.post('/api/otp/request', async (req, res) => {
    if (!allowRate(req.ip || 'local', 'otp_req', 15)) {
      res.status(429).json({ success: false, error: 'Too many OTP requests. Please wait a minute.' });
      return;
    }
    const result = await requestOtp(String(req.body?.mobile || ''));
    if (!result.ok) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({
      success: true,
      challengeId: result.challengeId,
      registered: result.registered,
      message: result.message,
    });
  });

  app.post('/api/otp/verify', async (req, res) => {
    if (!allowRate(req.ip || 'local', 'otp_ver', 20)) {
      res.status(429).json({ success: false, error: 'Too many attempts. Please wait a minute.' });
      return;
    }
    const result = await verifyOtp(
      String(req.body?.challengeId || ''),
      String(req.body?.otp || ''),
      typeof req.body?.name === 'string' ? req.body.name : ''
    );
    if (!result.ok || !result.data) {
      res.status(result.status).json({
        success: false,
        expired: Boolean(result.expired),
        needsName: Boolean(result.needsName),
        error: result.error,
      });
      return;
    }
    res.json({ success: true, data: result.data });
  });

  app.post('/api/verify-token', async (req, res) => {
    if (!allowRate(req.ip || 'local', 'tok', 20)) {
      res.status(429).json({ success: false, error: 'Too many attempts. Please wait a minute.' });
      return;
    }
    const result = await verifySessionToken(String(req.body?.token || ''));
    if (!result.ok || !result.data) {
      res.status(result.status).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, data: result.data });
  });

  app.get('/api/courses', async (_req, res) => {
    try {
      const courses = await fetchCourses();
      res.json({ success: true, count: courses.length, courses });
    } catch {
      res.status(502).json({ success: false, error: 'Unable to load courses right now.' });
    }
  });

  app.get('/api/subjects', async (req, res) => {
    const courseId = String(req.query.courseId || '').trim();
    if (!courseId) {
      res.status(400).json({ success: false, error: 'courseId required' });
      return;
    }
    try {
      const details = await fetchCourseDetails(courseId);
      res.json({ success: true, ...details });
    } catch {
      res.status(502).json({ success: false, error: 'Unable to load course subjects right now.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    app.use((req, res, next) => {
      const p = (req.url || '').split('?')[0].toLowerCase();
      if (p.startsWith('/server/') || p === '/server.ts') {
        res.status(404).end('Not Found');
        return;
      }
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Education Baba portal listening on http://localhost:${PORT}`);
  });
  server.on('error', (err) => {
    console.error('Server error:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
