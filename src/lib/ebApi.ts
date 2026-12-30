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

export interface SubjectItem {
  id: string;
  title: string;
}

export interface SessionUser {
  userId: string;
  name: string;
  token: string;
}

const SESSION_KEY = 'eb_portal_session';

export function getSavedSession(): SessionUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.token && parsed?.userId) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function saveSession(user: SessionUser): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export async function apiFetchCourses(): Promise<CourseItem[]> {
  const res = await fetch('/api/courses');
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || 'Failed to load courses.');
  }
  return Array.isArray(json.courses) ? json.courses : [];
}

export async function apiFetchCourseDetails(courseId: string): Promise<{
  subjects: SubjectItem[];
  faculty: string[];
}> {
  const res = await fetch(`/api/subjects?courseId=${encodeURIComponent(courseId)}`);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || 'Failed to load subjects.');
  }
  return {
    subjects: Array.isArray(json.subjects) ? json.subjects : [],
    faculty: Array.isArray(json.faculty) ? json.faculty : [],
  };
}

export async function apiRequestOtp(mobile: string): Promise<{
  challengeId: string;
  registered: boolean;
  message: string;
}> {
  const res = await fetch('/api/otp/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.challengeId) {
    throw new Error(json?.error || 'Could not send OTP.');
  }
  return {
    challengeId: String(json.challengeId),
    registered: Boolean(json.registered),
    message: String(json.message || 'OTP sent to your mobile number.'),
  };
}

export async function apiVerifyOtp(challengeId: string, otp: string, name?: string): Promise<SessionUser> {
  const res = await fetch('/api/otp/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ challengeId, otp, name }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.data?.token) {
    const err = new Error(json?.error || 'Invalid OTP.') as Error & { expired?: boolean };
    err.expired = Boolean(json?.expired);
    throw err;
  }
  return json.data;
}

export async function apiVerifySessionToken(token: string): Promise<SessionUser> {
  const res = await fetch('/api/verify-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success || !json?.data?.token) {
    throw new Error(json?.error || 'Invalid session token.');
  }
  return json.data;
}
