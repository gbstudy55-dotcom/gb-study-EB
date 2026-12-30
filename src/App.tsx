import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileText,
  GraduationCap,
  KeyRound,
  Loader2,
  LogOut,
  Phone,
  Radio,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  apiFetchCourseDetails,
  apiFetchCourses,
  apiRequestOtp,
  apiVerifyOtp,
  apiVerifySessionToken,
  clearSession,
  CourseItem,
  getSavedSession,
  saveSession,
  SessionUser,
  SubjectItem,
} from './lib/ebApi';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(() => getSavedSession());
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'free' | 'paid'>('all');

  const [selectedCourse, setSelectedCourse] = useState<CourseItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [faculty, setFaculty] = useState<string[]>([]);

  const [showLoginModal, setShowLoginModal] = useState(false);
  const [authTab, setAuthTab] = useState<'otp' | 'token'>('otp');
  const [mobile, setMobile] = useState('');
  const [otpStep, setOtpStep] = useState<'phone' | 'verify'>('phone');
  const [challengeId, setChallengeId] = useState('');
  const [registered, setRegistered] = useState(true);
  const [otp, setOtp] = useState('');
  const [fullName, setFullName] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [tokenInput, setTokenInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    apiFetchCourses()
      .then((list) => setCourses(list))
      .catch((e: any) => setError(e?.message || 'Unable to load courses.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (filter === 'free' && !c.isFree) return false;
      if (filter === 'paid' && c.isFree) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.language.toLowerCase().includes(q)
      );
    });
  }, [courses, search, filter]);

  const openCourse = async (course: CourseItem) => {
    setSelectedCourse(course);
    setSubjects([]);
    setFaculty([]);
    setDetailLoading(true);
    try {
      const det = await apiFetchCourseDetails(course.id);
      setSubjects(det.subjects);
      setFaculty(det.faculty);
    } catch {
      setSubjects([{ id: 'eb_fallback', title: 'Course Syllabus & Content' }]);
    } finally {
      setDetailLoading(false);
    }
  };

  const resetOtpModal = () => {
    setOtpStep('phone');
    setChallengeId('');
    setOtp('');
    setFullName('');
    setRegistered(true);
    setAuthMsg(null);
  };

  const handleSendOtp = async () => {
    const clean = mobile.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(clean)) {
      throw new Error('Please enter a valid 10-digit Indian mobile number.');
    }
    const res = await apiRequestOtp(clean);
    setMobile(clean);
    setChallengeId(res.challengeId);
    setRegistered(res.registered);
    setOtp('');
    setOtpStep('verify');
    setCooldown(25);
    setAuthMsg({ type: 'ok', text: res.message });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthMsg(null);
    setAuthBusy(true);
    try {
      if (authTab === 'otp') {
        if (otpStep === 'phone') {
          await handleSendOtp();
        } else {
          const verified = await apiVerifyOtp(challengeId, otp, registered ? undefined : fullName.trim());
          saveSession(verified);
          setUser(verified);
          setAuthMsg({ type: 'ok', text: 'OTP verified! Signed in successfully.' });
          window.setTimeout(() => {
            setShowLoginModal(false);
            resetOtpModal();
          }, 500);
        }
      } else {
        const verified = await apiVerifySessionToken(tokenInput.trim());
        saveSession(verified);
        setUser(verified);
        setAuthMsg({ type: 'ok', text: 'Session verified successfully!' });
        window.setTimeout(() => {
          setShowLoginModal(false);
          setTokenInput('');
        }, 500);
      }
    } catch (err: any) {
      if (err?.expired) {
        setOtpStep('phone');
        setChallengeId('');
        setOtp('');
      }
      setAuthMsg({ type: 'err', text: err?.message || 'Authentication failed.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    clearSession();
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b1222]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/api/icon"
              alt="Education Baba"
              className="h-10 w-10 rounded-xl border border-blue-400/30 bg-white object-cover"
            />
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-white">Education Baba</h1>
              <p className="text-[11px] text-blue-300/90">BSEB &amp; CBSE Board Courses</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{user.name || user.userId}</span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  resetOtpModal();
                  setShowLoginModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500 cursor-pointer"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>OTP Login</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {selectedCourse ? (
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => setSelectedCourse(null)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to All Courses</span>
            </button>

            <div className="grid gap-6 rounded-3xl border border-white/10 bg-[#0d1526] p-5 md:grid-cols-12">
              <div className="md:col-span-5 overflow-hidden rounded-2xl border border-white/10 bg-slate-900">
                <img
                  src={selectedCourse.thumbnail}
                  alt={selectedCourse.name}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="md:col-span-7 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <h2 className="text-2xl font-bold text-white">{selectedCourse.name}</h2>
                  <div className="flex flex-wrap gap-2 text-xs text-slate-300">
                    {selectedCourse.liveCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/15 px-2.5 py-1 text-rose-200">
                        <Radio className="h-3.5 w-3.5" />
                        {selectedCourse.liveCount}+ Live
                      </span>
                    )}
                    {selectedCourse.videoCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-500/15 px-2.5 py-1 text-blue-200">
                        <Video className="h-3.5 w-3.5" />
                        {selectedCourse.videoCount}+ Videos
                      </span>
                    )}
                    {selectedCourse.pdfCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-200">
                        <FileText className="h-3.5 w-3.5" />
                        {selectedCourse.pdfCount}+ PDFs
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2 pt-1">
                    <span className="text-2xl font-extrabold text-blue-400">
                      {selectedCourse.isFree ? 'Free' : `₹${selectedCourse.price}`}
                    </span>
                    {!selectedCourse.isFree && selectedCourse.mrp > selectedCourse.price && (
                      <span className="text-sm text-slate-500 line-through">₹{selectedCourse.mrp}</span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-400/20 bg-blue-500/10 px-4 py-3 text-xs text-blue-100">
                  Paid classroom streaming requires an active OTP session on the official Education Baba portal.
                </div>
              </div>
            </div>

            {detailLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-slate-400">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-400" />
                Loading subjects &amp; faculty...
              </div>
            ) : (
              <div className="grid gap-6 md:grid-cols-12">
                <div className="md:col-span-8 rounded-2xl border border-white/10 bg-[#0d1526] p-5">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
                    <BookOpen className="h-4 w-4 text-blue-400" />
                    <span>Subjects &amp; Syllabus ({subjects.length})</span>
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {subjects.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-xs font-medium text-slate-200"
                      >
                        <GraduationCap className="h-4 w-4 shrink-0 text-blue-400" />
                        <span>{sub.title}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-4 rounded-2xl border border-white/10 bg-[#0d1526] p-5">
                  <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
                    <Users className="h-4 w-4 text-emerald-400" />
                    <span>Faculty ({faculty.length})</span>
                  </h3>
                  {faculty.length === 0 ? (
                    <p className="text-xs text-slate-400">Faculty info included inside course.</p>
                  ) : (
                    <div className="space-y-2">
                      {faculty.map((name) => (
                        <div
                          key={name}
                          className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-slate-200"
                        >
                          {name}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Education Baba courses..."
                  className="w-full rounded-xl border border-white/10 bg-[#0d1526] py-2.5 pr-4 pl-10 text-sm text-white outline-none placeholder:text-slate-500 focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0d1526] p-1 text-xs">
                {(['all', 'free', 'paid'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`rounded-lg px-3.5 py-1.5 font-semibold capitalize cursor-pointer ${
                      filter === tab ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-20 text-sm text-slate-400">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-blue-400" />
                Loading Education Baba courses...
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-center text-sm text-red-200">
                {error}
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-400">
                  Showing <strong className="text-white">{filtered.length}</strong> of {courses.length} courses
                </p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => openCourse(course)}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1526] text-left transition hover:border-blue-400/60 hover:-translate-y-0.5 cursor-pointer"
                    >
                      <div className="aspect-[16/9] w-full overflow-hidden bg-slate-900">
                        <img
                          src={course.thumbnail}
                          alt={course.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                        <div className="space-y-1.5">
                          <h3 className="line-clamp-2 text-sm font-bold text-white group-hover:text-blue-300">
                            {course.name}
                          </h3>
                          <p className="text-[11px] text-slate-400">{course.description}</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-white/10">
                          <div className="flex items-baseline gap-2">
                            <span className="text-sm font-bold text-blue-400">
                              {course.isFree ? 'Free' : `₹${course.price}`}
                            </span>
                            {!course.isFree && course.mrp > course.price && (
                              <span className="text-xs text-slate-500 line-through">₹{course.mrp}</span>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-blue-300">View Subjects →</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {showLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#0d1526] p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowLoginModal(false)}
              className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-5 flex items-center gap-3">
              <img src="/api/icon" alt="Education Baba" className="h-11 w-11 rounded-xl bg-white object-cover" />
              <div>
                <h2 className="text-lg font-bold text-white">Sign in to Education Baba</h2>
                <p className="text-xs text-slate-400">Mobile OTP login (no password needed)</p>
              </div>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('otp');
                  setAuthMsg(null);
                }}
                className={`rounded-lg py-2 font-semibold cursor-pointer ${
                  authTab === 'otp' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Mobile OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('token');
                  setAuthMsg(null);
                }}
                className={`rounded-lg py-2 font-semibold cursor-pointer ${
                  authTab === 'token' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Session Token
              </button>
            </div>

            {authMsg && (
              <div
                className={`mb-4 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  authMsg.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/30 bg-red-500/10 text-red-200'
                }`}
              >
                {authMsg.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{authMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authTab === 'otp' ? (
                otpStep === 'phone' ? (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-300">10-Digit Mobile Number</label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={12}
                        required
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="Enter 10-digit mobile number"
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-3 pr-4 pl-10 text-sm text-white outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs">
                      <span>OTP sent to <strong>+91 {mobile}</strong></span>
                      <button
                        type="button"
                        onClick={resetOtpModal}
                        className="font-semibold text-blue-300 hover:text-blue-200 cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                    {!registered && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-300">Full Name</label>
                        <div className="relative">
                          <UserCheck className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Enter your full name"
                            className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-3 pr-4 pl-10 text-sm text-white outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-300">Enter OTP</label>
                        <button
                          type="button"
                          disabled={authBusy || cooldown > 0}
                          onClick={async () => {
                            setAuthBusy(true);
                            setAuthMsg(null);
                            try {
                              await handleSendOtp();
                            } catch (e: any) {
                              setAuthMsg({ type: 'err', text: e?.message || 'Could not resend OTP.' });
                            } finally {
                              setAuthBusy(false);
                            }
                          }}
                          className="text-[11px] font-semibold text-blue-300 disabled:text-slate-500 cursor-pointer"
                        >
                          {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                        </button>
                      </div>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={8}
                          required
                          value={otp}
                          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                          placeholder="Enter OTP code"
                          className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-3 pr-4 pl-10 text-sm tracking-[0.25em] font-semibold text-white outline-none placeholder:tracking-normal placeholder:font-normal focus:border-blue-500"
                        />
                      </div>
                    </div>
                  </>
                )
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300">Session Token</label>
                  <textarea
                    rows={3}
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Paste your Education Baba session token..."
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] p-3 font-mono text-xs text-white outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
              >
                {authBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : authTab === 'otp' ? (
                  otpStep === 'phone' ? 'Send OTP' : 'Verify OTP & Login'
                ) : (
                  'Verify Token'
                )}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
              <span>All requests go securely through the local server</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
