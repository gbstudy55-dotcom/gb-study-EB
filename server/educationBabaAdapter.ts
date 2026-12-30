import crypto from 'crypto';

const EDUCATION_BABA_BASE = 'https://educationbaba.com';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.educationbaba.learningapp&hl=en';
const FALLBACK_ICON_URL = 'https://educationbaba.com/images/1709023193_favicon.png';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const CATALOG_TTL_MS = 5 * 60 * 1000;
const DETAIL_TTL_MS = 10 * 60 * 1000;
const MAX_CATALOG_PAGES = 10;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_CHALLENGES = 500;
const MAX_ICON_BYTES = 3 * 1024 * 1024;

export interface CourseItem {
  id: string;
  slug: string;
  name: string;
  thumbnail: string;
  description: string;
  price: number;
  mrp: number;
  isFree: boolean;
  language: string;
  liveCount: number;
  videoCount: number;
  pdfCount: number;
}

interface InternalCourse extends CourseItem {
  detailUrl: string;
}

export interface SubjectItem {
  id: string;
  title: string;
}

interface PendingOtpChallenge {
  csrfToken: string;
  cookies: Map<string, string>;
  mobile: string;
  registered: boolean;
  expiresAt: number;
}

let cachedCatalog: { ts: number; items: InternalCourse[] } | null = null;
const detailCache = new Map<string, { ts: number; subjects: SubjectItem[]; faculty: string[] }>();
let cachedIcon: { data: Buffer; contentType: string; ts: number } | null = null;
const pendingOtpChallenges = new Map<string, PendingOtpChallenge>();

function sanitizeError(raw: unknown, fallback = 'Request failed. Please try again.'): string {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  return s
    .replace(/https?:\/\/[a-z0-9.-]*(?:educationbaba\.com|educationbaba\.in|cloudfront\.net|b-cdn\.net)[^\s"'<>]*/gi, 'Portal Server')
    .replace(/\b[a-z0-9.-]*(?:educationbaba\.com|educationbaba\.in)\b/gi, 'Portal Server')
    .trim() || fallback;
}

function safeId(raw: unknown): string {
  const s = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{1,80}$/.test(s) ? s : '';
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, d) => {
      const code = parseInt(d, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function isAllowedImageUrl(raw: unknown): boolean {
  const s = String(raw || '').trim();
  if (!s || !/^https?:\/\//i.test(s) || /[\r\n\0]/.test(s)) return false;
  try {
    const parsed = new URL(s);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.includes(':')
    ) {
      return false;
    }
    return (
      host === 'educationbaba.com' ||
      host.endsWith('.educationbaba.com') ||
      host === 'educationbaba.in' ||
      host.endsWith('.educationbaba.in') ||
      host.endsWith('.cloudfront.net') ||
      host.endsWith('.b-cdn.net') ||
      host.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

function buildProxiedImageUrl(rawUrl: string): string {
  if (!rawUrl || !isAllowedImageUrl(rawUrl)) return '/api/icon';
  return `/api/image?url=${encodeURIComponent(rawUrl)}`;
}

async function fetchImageBytes(url: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!isAllowedImageUrl(url)) return null;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const ct = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('image/') || ct === 'image/svg+xml') return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_ICON_BYTES) return null;
    return { data: Buffer.from(arr), contentType: ct };
  } catch {
    return null;
  }
}

export async function getEducationBabaIcon(): Promise<{ data: Buffer; contentType: string } | null> {
  if (cachedIcon && Date.now() - cachedIcon.ts < 6 * 60 * 60 * 1000) {
    return { data: cachedIcon.data, contentType: cachedIcon.contentType };
  }

  try {
    const psRes = await fetch(PLAY_STORE_URL, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (psRes.ok) {
      const html = await psRes.text();
      const og = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
      const rawUrl = og?.[1] ? decodeHtmlEntities(og[1].trim()) : '';
      if (rawUrl && isAllowedImageUrl(rawUrl)) {
        const fetched = await fetchImageBytes(rawUrl);
        if (fetched) {
          cachedIcon = { ...fetched, ts: Date.now() };
          return fetched;
        }
      }
    }
  } catch {
    // fallback to official favicon
  }

  const fallback = await fetchImageBytes(FALLBACK_ICON_URL);
  if (fallback) {
    cachedIcon = { ...fallback, ts: Date.now() };
    return fallback;
  }
  return null;
}

function parseCoursesFromHtml(html: string): { courses: InternalCourse[]; maxPage: number } {
  const courses: InternalCourse[] = [];
  const seen = new Set<string>();
  const cardStarts = Array.from(
    html.matchAll(/<div[^>]+class="[^"]*bg-white rounded-4 shadow-sm border overflow-hidden h-100[^"]*"[^>]*>/g)
  );

  for (let i = 0; i < cardStarts.length; i++) {
    const startIdx = cardStarts[i].index ?? 0;
    const endIdx = i + 1 < cardStarts.length ? (cardStarts[i + 1].index ?? html.length) : Math.min(html.length, startIdx + 6000);
    const chunk = html.slice(startIdx, endIdx);

    const detailMatch = chunk.match(/href="(https:\/\/educationbaba\.com\/courses\/details\/(\d+)-([a-z0-9-]+))"/i);
    if (!detailMatch) continue;
    const detailUrl = detailMatch[1];
    const id = safeId(detailMatch[2]);
    const slug = detailMatch[3];
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const imgMatch = chunk.match(/<img[^>]+src="([^"]+)"/i);
    const rawThumb = imgMatch ? decodeHtmlEntities(imgMatch[1].trim()) : '';
    const thumbnail = buildProxiedImageUrl(rawThumb);

    const titleMatch = chunk.match(/<h6[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h6>/i);
    const altMatch = chunk.match(/<img[^>]+alt="([^"]+)"/i);
    const name = stripTags(titleMatch?.[1] || altMatch?.[1] || slug.replace(/-/g, ' '));

    const liveMatch = chunk.match(/(\d+)\+\s*Live/i);
    const videoMatch = chunk.match(/(\d+)\+\s*Video/i);
    const pdfMatch = chunk.match(/(\d+)\+\s*PDF/i);
    const liveCount = liveMatch ? Number(liveMatch[1]) : 0;
    const videoCount = videoMatch ? Number(videoMatch[1]) : 0;
    const pdfCount = pdfMatch ? Number(pdfMatch[1]) : 0;

    const priceMatch = chunk.match(/fw-bold text-primary[^>]*>\s*₹\s*([\d,]+)/i);
    const mrpMatch = chunk.match(/text-decoration-line-through[^>]*>\s*₹\s*([\d,]+)/i);
    const isFreeText = /<span[^>]*>\s*Free\s*<\/span>/i.test(chunk);
    const price = isFreeText ? 0 : priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : 0;
    const mrp = mrpMatch ? Number(mrpMatch[1].replace(/,/g, '')) : price;

    const mediumMatch = chunk.match(/bi-translate[^>]*><\/i>\s*([^<]+)/i);
    const language = mediumMatch ? stripTags(mediumMatch[1]) : 'Hindi / English';

    const metaParts: string[] = [];
    if (liveCount > 0) metaParts.push(`${liveCount}+ Live`);
    if (videoCount > 0) metaParts.push(`${videoCount}+ Videos`);
    if (pdfCount > 0) metaParts.push(`${pdfCount}+ PDFs`);

    courses.push({
      id,
      slug,
      name: name || `Course ${id}`,
      thumbnail,
      description: metaParts.join(' • ') || 'BSEB / CBSE Board Course',
      price: Number.isFinite(price) ? price : 0,
      mrp: Number.isFinite(mrp) ? mrp : 0,
      isFree: price <= 0,
      language,
      liveCount,
      videoCount,
      pdfCount,
      detailUrl,
    });
  }

  let maxPage = 1;
  for (const m of html.matchAll(/courses\?page=(\d+)/gi)) {
    const p = Number(m[1]);
    if (Number.isFinite(p) && p > maxPage) maxPage = p;
  }

  return { courses, maxPage: Math.min(MAX_CATALOG_PAGES, maxPage) };
}

async function fetchCatalogRaw(): Promise<InternalCourse[]> {
  if (cachedCatalog && Date.now() - cachedCatalog.ts < CATALOG_TTL_MS) {
    return cachedCatalog.items;
  }

  const firstRes = await fetch(`${EDUCATION_BABA_BASE}/courses`, {
    headers: { 'User-Agent': BROWSER_UA },
    signal: AbortSignal.timeout(12000),
  });
  if (!firstRes.ok) {
    throw new Error('Unable to load Education Baba courses right now.');
  }
  const firstHtml = await firstRes.text();
  const { courses: firstCourses, maxPage } = parseCoursesFromHtml(firstHtml);

  const byId = new Map<string, InternalCourse>();
  for (const c of firstCourses) byId.set(c.id, c);

  if (maxPage > 1) {
    const pages: number[] = [];
    for (let p = 2; p <= maxPage; p++) pages.push(p);
    for (let i = 0; i < pages.length; i += 4) {
      const slice = pages.slice(i, i + 4);
      const results = await Promise.all(
        slice.map(async (page) => {
          try {
            const res = await fetch(`${EDUCATION_BABA_BASE}/courses?page=${page}`, {
              headers: { 'User-Agent': BROWSER_UA },
              signal: AbortSignal.timeout(10000),
            });
            if (!res.ok) return [];
            const html = await res.text();
            return parseCoursesFromHtml(html).courses;
          } catch {
            return [];
          }
        })
      );
      for (const batch of results) {
        for (const c of batch) {
          if (!byId.has(c.id)) byId.set(c.id, c);
        }
      }
    }
  }

  const items = Array.from(byId.values());
  if (items.length > 0) cachedCatalog = { ts: Date.now(), items };
  return items;
}

export async function fetchCourses(): Promise<CourseItem[]> {
  const raw = await fetchCatalogRaw();
  return raw
    .map(({ detailUrl: _omit, ...pub }) => pub)
    .sort((a, b) => {
      if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
      return 0;
    });
}

export async function fetchCourseDetails(batchId: string): Promise<{
  subjects: SubjectItem[];
  faculty: string[];
}> {
  const cleanId = safeId(batchId);
  if (!cleanId) return { subjects: [], faculty: [] };
  const cached = detailCache.get(cleanId);
  if (cached && Date.now() - cached.ts < DETAIL_TTL_MS) {
    return { subjects: cached.subjects, faculty: cached.faculty };
  }

  const raw = await fetchCatalogRaw();
  const course = raw.find((c) => c.id === cleanId);
  if (!course) return { subjects: [], faculty: [] };

  const subjects: SubjectItem[] = [];
  const faculty: string[] = [];

  try {
    const res = await fetch(course.detailUrl, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const sylIdx = html.indexOf('id="syllabus"');
      if (sylIdx !== -1) {
        const sylChunk = html.slice(sylIdx, Math.min(html.length, sylIdx + 6000));
        const endMarker = sylChunk.indexOf('id="faculty"');
        const scoped = endMarker !== -1 ? sylChunk.slice(0, endMarker) : sylChunk;
        const liMatches = Array.from(
          scoped.matchAll(/<li[^>]+list-group-item[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/gi)
        );
        const candidates =
          liMatches.length > 0
            ? liMatches.map((m) => stripTags(m[1]))
            : Array.from(scoped.matchAll(/<h[56][^>]*>([\s\S]*?)<\/h[56]>/gi)).map((m) => stripTags(m[1]));
        const seen = new Set<string>();
        candidates.forEach((title, idx) => {
          if (
            !title ||
            title.length < 2 ||
            title.length > 90 ||
            /subjects\s*&\s*course\s*syllabus|top\s*educators|full\s*syllabus/i.test(title)
          ) {
            return;
          }
          const key = title.toLowerCase();
          if (seen.has(key)) return;
          seen.add(key);
          subjects.push({ id: `eb_sub_${idx + 1}`, title });
        });
      }

      const facIdx = html.indexOf('id="faculty"');
      if (facIdx !== -1) {
        const facChunk = html.slice(facIdx, Math.min(html.length, facIdx + 4000));
        for (const m of facChunk.matchAll(/<h[56][^>]*>([\s\S]*?)<\/h[56]>/gi)) {
          const f = stripTags(m[1]);
          if (f && f.length >= 2 && f.length <= 60 && !/top\s*educators|instructors/i.test(f)) {
            if (!faculty.includes(f)) faculty.push(f);
          }
        }
      }
    }
  } catch {
    // fallback below
  }

  if (subjects.length === 0) {
    subjects.push({ id: 'eb_overview', title: 'Course Syllabus & Content' });
  }
  detailCache.set(cleanId, { ts: Date.now(), subjects, faculty });
  return { subjects, faculty };
}

function cleanupExpiredOtpChallenges(): void {
  const now = Date.now();
  for (const [k, v] of pendingOtpChallenges.entries()) {
    if (v.expiresAt <= now) pendingOtpChallenges.delete(k);
  }
  while (pendingOtpChallenges.size > MAX_OTP_CHALLENGES) {
    const oldest = pendingOtpChallenges.keys().next().value;
    if (!oldest) break;
    pendingOtpChallenges.delete(oldest);
  }
}

function mergeCookies(jar: Map<string, string>, headers: Headers): void {
  const setCookies: string[] =
    typeof (headers as any).getSetCookie === 'function'
      ? (headers as any).getSetCookie()
      : (() => {
          const s = headers.get('set-cookie');
          return s ? [s] : [];
        })();
  for (const raw of setCookies) {
    const pair = String(raw || '').split(';')[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

function serializeCookies(jar: Map<string, string>): string {
  return Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
}

function normalizeMobile(raw: unknown): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : '';
}

export async function requestOtp(rawMobile: string) {
  cleanupExpiredOtpChallenges();
  const mobile = normalizeMobile(rawMobile);
  if (!mobile) {
    return { ok: false, status: 400, error: 'Please enter a valid 10-digit Indian mobile number.' };
  }
  try {
    const jar = new Map<string, string>();
    const pageRes = await fetch(`${EDUCATION_BABA_BASE}/login`, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(10000),
    });
    if (!pageRes.ok) {
      return { ok: false, status: 502, error: 'Unable to reach Education Baba login service.' };
    }
    mergeCookies(jar, pageRes.headers);
    const html = await pageRes.text();
    const csrfToken = html.match(/name="_token"\s+value="([^"]+)"/i)?.[1]?.trim() || '';
    if (!csrfToken) {
      return { ok: false, status: 502, error: 'Unable to start OTP session.' };
    }

    const res = await fetch(`${EDUCATION_BABA_BASE}/auth/request`, {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_UA,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-TOKEN': csrfToken,
        Origin: EDUCATION_BABA_BASE,
        Referer: `${EDUCATION_BABA_BASE}/login`,
        Cookie: serializeCookies(jar),
      },
      body: new URLSearchParams({ _token: csrfToken, username: mobile, remember: '1' }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    mergeCookies(jar, res.headers);
    const data: any = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { ok: false, status: 400, error: sanitizeError(data?.message, 'Could not send OTP.') };
    }

    const challengeId = crypto.randomBytes(24).toString('hex');
    const registered = Boolean(data.registered);
    pendingOtpChallenges.set(challengeId, {
      csrfToken,
      cookies: jar,
      mobile,
      registered,
      expiresAt: Date.now() + OTP_TTL_MS,
    });
    return {
      ok: true,
      status: 200,
      challengeId,
      registered,
      message: sanitizeError(data.message, 'OTP sent to your mobile number.'),
    };
  } catch {
    return { ok: false, status: 502, error: 'Unable to send OTP right now.' };
  }
}

export async function verifyOtp(rawChallengeId: string, rawOtp: string, rawName?: string) {
  cleanupExpiredOtpChallenges();
  const challengeId = String(rawChallengeId || '').trim();
  const otp = String(rawOtp || '').replace(/\D/g, '');
  const cleanName = String(rawName || '').trim().slice(0, 60);

  if (!/^[a-f0-9]{48}$/.test(challengeId)) {
    return { ok: false, status: 400, expired: true, error: 'OTP session expired. Please request a new OTP.' };
  }
  const ch = pendingOtpChallenges.get(challengeId);
  if (!ch || ch.expiresAt <= Date.now()) {
    pendingOtpChallenges.delete(challengeId);
    return { ok: false, status: 400, expired: true, error: 'OTP session expired. Please request a new OTP.' };
  }
  if (!/^\d{4,8}$/.test(otp)) {
    return { ok: false, status: 400, error: 'Please enter the valid numeric OTP.' };
  }
  if (!ch.registered && cleanName.length < 2) {
    return { ok: false, status: 400, needsName: true, error: 'Please enter your full name to continue.' };
  }

  try {
    const params: Record<string, string> = { _token: ch.csrfToken, otp, remember: '1' };
    if (cleanName) params.name = cleanName;
    const res = await fetch(`${EDUCATION_BABA_BASE}/auth/verify`, {
      method: 'POST',
      headers: {
        'User-Agent': BROWSER_UA,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-TOKEN': ch.csrfToken,
        Origin: EDUCATION_BABA_BASE,
        Referer: `${EDUCATION_BABA_BASE}/login`,
        Cookie: serializeCookies(ch.cookies),
      },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(10000),
    });
    mergeCookies(ch.cookies, res.headers);
    const data: any = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      if (data?.expired) pendingOtpChallenges.delete(challengeId);
      return {
        ok: false,
        status: 400,
        expired: Boolean(data?.expired),
        error: sanitizeError(data?.message, 'Invalid OTP. Please try again.'),
      };
    }

    pendingOtpChallenges.delete(challengeId);
    const sessionVal = ch.cookies.get('webxapp_session') || '';
    const token = sessionVal ? `webxapp_session=${sessionVal}` : serializeCookies(ch.cookies);
    return {
      ok: true,
      status: 200,
      data: {
        userId: ch.mobile,
        name: cleanName || 'Education Baba Student',
        token,
      },
    };
  } catch {
    return { ok: false, status: 502, error: 'Unable to verify OTP right now.' };
  }
}

export async function verifySessionToken(rawToken: string) {
  const clean = String(rawToken || '').trim();
  if (!clean || clean.length < 20) {
    return { ok: false, status: 400, error: 'Please paste a valid Education Baba session token.' };
  }
  const cookieHeader = clean.includes('=')
    ? clean.replace(/[\r\n]/g, '')
    : `webxapp_session=${clean.replace(/[\r\n]/g, '')}`;
  try {
    const res = await fetch(`${EDUCATION_BABA_BASE}/login`, {
      headers: { 'User-Agent': BROWSER_UA, Cookie: cookieHeader },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    const loc = String(res.headers.get('location') || '').toLowerCase();
    if (res.status >= 300 && res.status < 400 && loc && !loc.includes('/login')) {
      return {
        ok: true,
        status: 200,
        data: { userId: 'educationbaba_user', name: 'Education Baba Student', token: cookieHeader },
      };
    }
    return { ok: false, status: 400, error: 'Session is expired or invalid. Please sign in again with OTP.' };
  } catch {
    return { ok: false, status: 502, error: 'Unable to verify session right now.' };
  }
}
