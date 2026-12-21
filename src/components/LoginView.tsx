import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, LogOut, Mail, RefreshCw, ShieldCheck, Store } from 'lucide-react';
import { isEmailAllowed, UNAUTHORIZED_EMAIL_MESSAGE } from '../config/allowedEmails';
import { auth, firebaseProjectId } from '../firebase';
import { DEACTIVATED_ACCOUNT_MESSAGE, getMyAccountAccess } from '../services/accountService';
import {
  bicara,
  clearPreviewWelcomeSpoken,
  formatPreviewVisitorName,
  isPreviewVoiceMuted,
  markPreviewWelcomeSpoken,
} from '../lib/previewSpeech';
import { clearPreviewName, recordPreviewLog, savePreviewName } from '../services/previewService';
import { ADMIN_EMAIL } from '../types';

interface LoginViewProps {
  externalError?: string | null;
  onClearExternalError?: () => void;
  onPreviewEntered?: (name: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  externalError,
  onClearExternalError,
  onPreviewEntered,
  onNotify,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewName, setPreviewName] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [needsAnonymousEnable, setNeedsAnonymousEnable] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);

  const activeError = errorMsg || externalError || null;

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    switch (code) {
      case 'auth/operation-not-allowed':
        setNeedsProviderEnable(true);
        return 'Login Email & Password belum diaktifkan di Firebase Console proyek ini. Aktifkan di menu Authentication > Sign-in method, atau gunakan tombol Masuk dengan Google di bawah.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Email atau password salah. Periksa kembali data login Anda.';
      case 'auth/email-already-in-use':
        return 'Email ini sudah terdaftar. Silakan pindah ke tab Masuk.';
      case 'auth/weak-password':
        return 'Password minimal 6 karakter.';
      case 'auth/invalid-email':
        return 'Format email tidak valid.';
      case 'auth/too-many-requests':
        return 'Terlalu banyak percobaan login. Tunggu beberapa saat lalu coba lagi.';
      case 'auth/popup-closed-by-user':
        return 'Jendela login Google ditutup sebelum selesai.';
      default:
        return err instanceof Error ? err.message : 'Gagal memproses login.';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    onClearExternalError?.();
    setNeedsProviderEnable(false);

    if (!email.trim() || !password) {
      setErrorMsg('Email dan password wajib diisi.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const isAdminEmail = cred.user.email?.trim().toLowerCase() === ADMIN_EMAIL;
        if (!isAdminEmail) {
          let access = null;
          try {
            access = await getMyAccountAccess(cred.user);
          } catch {
            access = null;
          }
          if (access && !access.active) {
            await signOut(auth);
            setErrorMsg(DEACTIVATED_ACCOUNT_MESSAGE);
            return;
          }
          if (!isEmailAllowed(cred.user.email) && !access) {
            await signOut(auth);
            setErrorMsg(UNAUTHORIZED_EMAIL_MESSAGE);
            return;
          }
        }
        onNotify('success', 'Berhasil masuk ke akun.');
      } else {
        if (!isEmailAllowed(email.trim())) {
          setErrorMsg(UNAUTHORIZED_EMAIL_MESSAGE);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 100) });
        }
        await sendEmailVerification(cred.user);
        onNotify('info', 'Akun dibuat. Link verifikasi telah dikirim ke email Anda.');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    onClearExternalError?.();
    setNeedsProviderEnable(false);
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const isAdminEmail = cred.user.email?.trim().toLowerCase() === ADMIN_EMAIL;
      if (!isAdminEmail) {
        let access = null;
        try {
          access = await getMyAccountAccess(cred.user);
        } catch {
          access = null;
        }
        if (access && !access.active) {
          await signOut(auth);
          setErrorMsg(DEACTIVATED_ACCOUNT_MESSAGE);
          return;
        }
        if (!isEmailAllowed(cred.user.email) && !access) {
          await signOut(auth);
          setErrorMsg(UNAUTHORIZED_EMAIL_MESSAGE);
          return;
        }
      }
      onNotify('success', 'Berhasil masuk dengan akun Google.');
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setErrorMsg('Masukkan alamat email Anda terlebih dahulu untuk reset password.');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      onNotify('success', 'Email reset password telah dikirim ke ' + email.trim());
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleTestSpeech = () => {
    setErrorMsg(null);
    const cleanName = formatPreviewVisitorName(previewName);
    if (!cleanName) {
      setErrorMsg('Masukkan nama terlebih dahulu untuk mencoba suara.');
      return;
    }
    const ok = bicara(cleanName);
    if (!ok) {
      onNotify('info', 'Suara Bahasa Indonesia tidak tersedia di perangkat ini.');
    }
  };

  const handlePreviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNeedsAnonymousEnable(false);
    setNeedsProviderEnable(false);
    onClearExternalError?.();

    const cleanName = formatPreviewVisitorName(previewName);
    if (!cleanName || cleanName.length < 3) {
      setErrorMsg('Nama wajib diisi, minimal 3 huruf.');
      return;
    }

    setPreviewLoading(true);
    try {
      savePreviewName(cleanName);
      const cred = await signInAnonymously(auth);
      onPreviewEntered?.(cleanName);
      try {
        await updateProfile(cred.user, { displayName: cleanName.slice(0, 60) });
      } catch {
        // Ignore profile update failure on anonymous sessions
      }
      try {
        await recordPreviewLog(cred.user, cleanName);
      } catch {
        // Keep preview accessible even if log write hits a transient issue
      }
      onNotify('success', `Masuk Mode Pratinjau sebagai ${cleanName}.`);
    } catch (err) {
      clearPreviewName();
      clearPreviewWelcomeSpoken();
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/admin-restricted-operation' ||
        code === 'auth/operation-not-allowed'
      ) {
        setNeedsAnonymousEnable(true);
        setErrorMsg(
          'Mode Pratinjau tanpa password (Anonymous Auth) belum diaktifkan di Firebase Console proyek ini.'
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk Mode Pratinjau.');
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Red & White Brand Banner */}
        <div className="bg-red-600 px-6 py-7 text-white text-center">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-white text-red-600 flex items-center justify-center shadow-sm">
            <Store className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">KDKMP GLAGAHARUM</h1>
          <p className="text-xs text-red-100 mt-1">Sistem Stok Barang &amp; Penjualan</p>
        </div>

        <div className="p-6">
          {previewOpen ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(false);
                  setErrorMsg(null);
                  setNeedsAnonymousEnable(false);
                }}
                className="min-h-[36px] text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali ke Login Admin / Kasir
              </button>

              <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-1">
                <div className="flex items-center gap-2 text-amber-950 font-extrabold text-sm">
                  <Eye className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Masuk Pratinjau (Hanya Lihat)</span>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Tidak perlu email atau password. Cukup masukkan nama Anda untuk melihat seluruh
                  menu tanpa bisa mengubah data apa pun.
                </p>
              </div>

              {activeError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed flex gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p>{activeError}</p>
                    {needsAnonymousEnable && (
                      <div className="mt-2 pt-2 border-t border-red-200 text-red-700 space-y-1">
                        <p className="font-semibold">Cara aktifkan (1 kali saja oleh Admin):</p>
                        <p>1. Buka Firebase Console &rarr; Authentication &rarr; Sign-in method</p>
                        <p>2. Klik Add new provider &rarr; Anonymous &rarr; Enable &rarr; Save</p>
                        <a
                          href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block font-semibold underline text-red-700 mt-1"
                        >
                          Buka Pengaturan Firebase Console
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handlePreviewSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="preview-name-input"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Masukkan Nama Anda
                  </label>
                  <div className="flex items-stretch gap-2">
                    <input
                      id="preview-name-input"
                      type="text"
                      required
                      minLength={3}
                      maxLength={60}
                      autoFocus
                      value={previewName}
                      onChange={(e) => setPreviewName(e.target.value)}
                      placeholder="Contoh: Bayu"
                      className="flex-1 min-w-0 min-h-[48px] px-4 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={handleTestSpeech}
                      className="shrink-0 min-h-[48px] px-3.5 rounded-xl border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-extrabold whitespace-nowrap transition-colors"
                    >
                      🔊 Tes Suara
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Wajib diisi, minimal 3 huruf.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={previewLoading}
                  onClick={() => {
                    const cleanName = formatPreviewVisitorName(previewName);
                    if (!cleanName || cleanName.length < 3) return;
                    if (!isPreviewVoiceMuted()) {
                      bicara(cleanName);
                      markPreviewWelcomeSpoken();
                    }
                  }}
                  className="w-full min-h-[50px] bg-amber-400 hover:bg-amber-500 disabled:bg-amber-200 text-amber-950 font-extrabold text-sm rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  <Eye className="w-4 h-4" />
                  {previewLoading ? 'Membuka Pratinjau...' : 'Masuk Pratinjau'}
                </button>
              </form>
            </div>
          ) : (
          <>
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`min-h-[44px] text-sm font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-white text-red-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`min-h-[44px] text-sm font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-white text-red-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          {activeError && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs leading-relaxed flex gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p>{activeError}</p>
                {needsProviderEnable && (
                  <div className="mt-2 pt-2 border-t border-red-200 text-red-700 space-y-1">
                    <p className="font-semibold">Cara aktifkan Email/Password:</p>
                    <p>1. Buka Firebase Console &rarr; Authentication &rarr; Sign-in method</p>
                    <p>2. Klik Add new provider &rarr; Email/Password &rarr; Enable</p>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block font-semibold underline text-red-700 mt-1"
                    >
                      Buka Pengaturan Firebase Console
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Petugas / Toko
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Contoh: Kasir Glagaharum"
                  maxLength={100}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  autoComplete="email"
                  className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-xs font-medium text-red-600 hover:text-red-700"
                  >
                    Lupa password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full min-h-[44px] pl-10 pr-11 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white font-semibold text-sm rounded-xl transition-colors shadow-xs"
            >
              {loading
                ? 'Memproses...'
                : mode === 'login'
                ? 'Masuk Sekarang'
                : 'Daftar & Kirim Verifikasi'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs text-slate-400 font-medium">atau</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full min-h-[46px] bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2.5 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            Masuk dengan Google
          </button>

          <div className="mt-5 pt-5 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setPreviewOpen(true);
                setErrorMsg(null);
                setNeedsProviderEnable(false);
                setNeedsAnonymousEnable(false);
                onClearExternalError?.();
              }}
              className="w-full min-h-[52px] bg-amber-400 hover:bg-amber-500 text-amber-950 font-extrabold text-sm rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
            >
              <Eye className="w-5 h-5" />
              Masuk sebagai Peninjau
            </button>
            <p className="text-[11px] text-center text-slate-500 mt-1.5">
              Lihat pratinjau aplikasi hanya dengan nama — tanpa email &amp; password
            </p>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
};

interface EmailVerificationViewProps {
  user: User;
  onVerified: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const EmailVerificationView: React.FC<EmailVerificationViewProps> = ({
  user,
  onVerified,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);

  const handleResend = async () => {
    setBusy(true);
    try {
      await sendEmailVerification(user);
      onNotify('success', `Email verifikasi dikirim ulang ke ${user.email}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengirim email verifikasi.');
    } finally {
      setBusy(false);
    }
  };

  const handleCheck = async () => {
    setBusy(true);
    try {
      await user.reload();
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true);
        onVerified();
      } else {
        onNotify('info', 'Email belum terverifikasi. Silakan klik link di kotak masuk/spam Anda.');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memeriksa status verifikasi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 shadow-sm text-center">
        <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Verifikasi Email Diperlukan</h2>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Untuk keamanan data toko <span className="font-semibold text-slate-900">KDKMP GLAGAHARUM</span>,
          silakan klik link verifikasi yang telah dikirim ke{' '}
          <span className="font-semibold text-red-600">{user.email}</span>.
        </p>

        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleCheck}
            className="w-full min-h-[46px] bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4" />
            Sudah Verifikasi, Lanjutkan
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleResend}
            className="w-full min-h-[46px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Kirim Ulang Email Verifikasi
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => signOut(auth)}
            className="w-full min-h-[44px] text-slate-500 hover:text-red-600 text-sm font-medium inline-flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Ganti Akun / Keluar
          </button>
        </div>
      </div>
    </div>
  );
};
