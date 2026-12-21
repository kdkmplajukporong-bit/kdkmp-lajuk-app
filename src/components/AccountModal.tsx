import React, { useEffect, useState } from 'react';
import { signOut, User } from 'firebase/auth';
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { formatDateTime } from '../lib/formatters';
import {
  createManagedAccount,
  deleteManagedAccount,
  setManagedAccountActive,
  subscribeAccountAccessList,
  updateManagedAccountExport,
  updateManagedAccountRole,
} from '../services/accountService';
import { deletePreviewLog, subscribePreviewLogs } from '../services/previewService';
import { AccountAccess, ADMIN_EMAIL, PreviewLog, UserRole } from '../types';

interface AccountModalProps {
  open: boolean;
  user: User;
  userRole: UserRole;
  isPreviewSession?: boolean;
  previewName?: string;
  accountAccess?: AccountAccess | null;
  onExitPreview?: () => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  user,
  userRole,
  isPreviewSession = false,
  previewName = '',
  accountAccess,
  onExitPreview,
  onClose,
  onNotify,
}) => {
  const isAdmin = Boolean(
    user.email?.trim().toLowerCase() === ADMIN_EMAIL && user.emailVerified
  );

  // Managed accounts list (Admin only)
  const [accounts, setAccounts] = useState<AccountAccess[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  // Preview visitor logs (Admin only)
  const [previewLogs, setPreviewLogs] = useState<PreviewLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);

  // Create account form (Admin only)
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newRole, setNewRole] = useState<'viewer' | 'staff'>('viewer');
  const [newAllowExport, setNewAllowExport] = useState(false);
  const [creating, setCreating] = useState(false);

  // Per-account action state
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AccountAccess | null>(null);

  useEffect(() => {
    if (!open || !isAdmin) return;
    setLoadingAccounts(true);
    const unsub = subscribeAccountAccessList(
      (items) => {
        setAccounts(items);
        setLoadingAccounts(false);
      },
      (err) => {
        setLoadingAccounts(false);
        onNotify('error', err.message || 'Gagal memuat daftar akun.');
      }
    );
    return unsub;
  }, [open, isAdmin, onNotify]);

  useEffect(() => {
    if (!open || !isAdmin) return;
    setLoadingLogs(true);
    const unsub = subscribePreviewLogs(
      (items) => {
        setPreviewLogs(items);
        setLoadingLogs(false);
      },
      (err) => {
        setLoadingLogs(false);
        onNotify('error', err.message || 'Gagal memuat riwayat pratinjau.');
      }
    );
    return unsub;
  }, [open, isAdmin, onNotify]);

  if (!open) return null;

  const cleanPreviewName = (previewName || user.displayName || 'Peninjau').trim();

  const displayName =
    accountAccess?.displayName || user.displayName || user.email?.split('@')[0] || 'Pengguna';

  const roleBadge =
    userRole === 'admin' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 border border-red-200 text-red-700 text-[11px] font-extrabold">
        Admin
      </span>
    ) : userRole === 'viewer' ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold">
        <Eye className="w-3 h-3" />
        Peninjau
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold">
        Kasir
      </span>
    );

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      onNotify('success', 'UID akun berhasil disalin.');
    } catch {
      onNotify('info', `UID Anda: ${user.uid}`);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await createManagedAccount(user, {
        displayName: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        allowExport: newRole === 'viewer' ? newAllowExport : true,
      });

      if (newRole === 'viewer') {
        onNotify(
          'success',
          `Akun Peninjau "${newName.trim()}" siap dipakai! Login langsung dengan email & password tersebut.`
        );
      } else {
        onNotify(
          'success',
          res.verificationSent
            ? `Akun Kasir "${newName.trim()}" dibuat. Link verifikasi dikirim ke email tersebut.`
            : `Akun Kasir "${newName.trim()}" dibuat.`
        );
      }
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('viewer');
      setNewAllowExport(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuat akun baru.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleRole = async (acc: AccountAccess) => {
    const nextRole: 'viewer' | 'staff' = acc.role === 'viewer' ? 'staff' : 'viewer';
    setBusyUid(acc.uid);
    try {
      await updateManagedAccountRole(user, acc, nextRole);
      onNotify(
        'success',
        nextRole === 'viewer'
          ? `${acc.displayName} diubah menjadi Peninjau (hanya lihat).`
          : `${acc.displayName} diubah menjadi Kasir (akses penuh toko).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengubah jenis akun.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleExport = async (acc: AccountAccess) => {
    setBusyUid(acc.uid);
    try {
      await updateManagedAccountExport(acc.uid, !acc.allowExport);
      onNotify(
        'success',
        !acc.allowExport
          ? `${acc.displayName} kini diizinkan mengunduh / mengekspor data.`
          : `Izin unduh / ekspor dicabut dari ${acc.displayName}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengubah izin unduh.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleActive = async (acc: AccountAccess) => {
    setBusyUid(acc.uid);
    try {
      await setManagedAccountActive(user, acc, !acc.active);
      onNotify(
        'success',
        acc.active
          ? `Akun ${acc.displayName} dinonaktifkan dan tidak bisa login lagi.`
          : `Akun ${acc.displayName} diaktifkan kembali.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengubah status akun.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusyUid(confirmDelete.uid);
    try {
      await deleteManagedAccount(confirmDelete.uid);
      onNotify(
        'success',
        `Akses akun ${confirmDelete.displayName} dihapus. Akun tersebut tidak bisa masuk lagi.`
      );
      setConfirmDelete(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeletePreviewLog = async (logId: string) => {
    setDeletingLogId(logId);
    try {
      await deletePreviewLog(logId);
      onNotify('success', 'Catatan kunjungan pratinjau dihapus.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus catatan kunjungan.');
    } finally {
      setDeletingLogId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isAdmin ? 'Akun & Kelola Akses' : isPreviewSession ? 'Sesi Pratinjau' : 'Profil Akun'}
            </h3>
            <p className="text-xs text-slate-500">KDKMP GLAGAHARUM</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan akun"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current User Profile Card */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">
                  {isPreviewSession ? `Pratinjau: ${cleanPreviewName}` : displayName}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {isPreviewSession ? 'Sesi pratinjau tanpa email & password' : user.email}
                </p>
              </div>
              {isPreviewSession ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold shrink-0">
                  <Eye className="w-3 h-3" />
                  Pratinjau
                </span>
              ) : (
                roleBadge
              )}
            </div>

            {!isPreviewSession && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <span className="text-xs text-slate-500">ID Akun (UID)</span>
                <button
                  type="button"
                  onClick={handleCopyUid}
                  className="text-xs font-mono text-red-600 hover:text-red-700 inline-flex items-center gap-1"
                >
                  <span className="truncate max-w-[160px]">{user.uid}</span>
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            )}

            {userRole === 'viewer' && (
              <div className="rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-[11px] font-semibold text-amber-950 leading-relaxed">
                {isPreviewSession ? (
                  <>
                    <strong>Mode Pratinjau</strong> - Hanya bisa melihat, tidak bisa mengubah data.
                    Anda dapat meninjau semua menu, riwayat, laporan, dan foto dokumen.
                  </>
                ) : (
                  <>
                    Akun ini berstatus <strong>Peninjau</strong> (review only). Anda bisa melihat
                    semua menu, riwayat, laporan, dan foto dokumen, namun tidak dapat mengubah atau
                    menghapus data apa pun.
                  </>
                )}
              </div>
            )}
          </div>

          {/* Admin Only: Create & Manage Peninjau / Kasir Accounts */}
          {isAdmin && (
            <div className="space-y-4">
              {/* Create Managed Account Form */}
              <form
                onSubmit={handleCreateAccount}
                className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3"
              >
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Buat Akun Peninjau / Kasir
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Akun Anda sebagai Admin tetap login &amp; tidak terkeluar
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setNewRole('viewer');
                      setNewAllowExport(false);
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      newRole === 'viewer'
                        ? 'bg-amber-400 text-amber-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Peninjau
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewRole('staff');
                      setNewAllowExport(true);
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      newRole === 'staff'
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    Kasir Biasa
                  </button>
                </div>

                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama akun (mis: Budi - Review)"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                />

                <input
                  type="email"
                  required
                  maxLength={150}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email login (mis: review@contoh.com)"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                />

                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Password (minimal 6 karakter)"
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    aria-label={showNewPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600"
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {newRole === 'viewer' && (
                  <label className="flex items-start gap-2.5 px-1 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newAllowExport}
                      onChange={(e) => setNewAllowExport(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <span className="leading-snug">
                      Izinkan unduh / ekspor data (Excel, Cetak Barcode, Unduh foto/PDF). Biarkan
                      kosong untuk keamanan review.
                    </span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={creating}
                  className={`w-full min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                    newRole === 'viewer'
                      ? 'bg-amber-400 hover:bg-amber-500 text-amber-950'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                  }`}
                >
                  {creating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Membuat Akun...
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      {newRole === 'viewer' ? 'Buat Akun Peninjau' : 'Buat Akun Kasir'}
                    </>
                  )}
                </button>
              </form>

              {/* Managed Account List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-red-600" />
                    Kelola Akun ({accounts.length})
                  </h4>
                </div>

                {loadingAccounts ? (
                  <div className="p-4 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                    Memuat daftar akun...
                  </div>
                ) : accounts.length === 0 ? (
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
                    Belum ada akun Peninjau atau Kasir yang ditambahkan.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {accounts.map((acc) => {
                      const isBusy = busyUid === acc.uid;
                      return (
                        <div
                          key={acc.uid}
                          className={`p-3.5 rounded-2xl border space-y-2.5 ${
                            acc.active
                              ? 'bg-white border-slate-200'
                              : 'bg-slate-50 border-slate-200 opacity-75'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-slate-900 truncate">
                                {acc.displayName}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">{acc.email}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                                  acc.role === 'viewer'
                                    ? 'bg-amber-100 border border-amber-300 text-amber-900'
                                    : 'bg-red-100 border border-red-200 text-red-700'
                                }`}
                              >
                                {acc.role === 'viewer' ? 'Peninjau' : 'Kasir'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  acc.active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {acc.active ? 'Aktif' : 'Nonaktif'}
                              </span>
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleRole(acc)}
                              className="min-h-[34px] px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <RefreshCw className="w-3 h-3" />
                              {acc.role === 'viewer' ? 'Ubah ke Kasir' : 'Ubah ke Peninjau'}
                            </button>

                            {acc.role === 'viewer' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleExport(acc)}
                                className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 ${
                                  acc.allowExport
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-300 bg-white text-slate-600'
                                }`}
                              >
                                <Download className="w-3 h-3" />
                                Unduh: {acc.allowExport ? 'Boleh' : 'Tutup'}
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(acc)}
                              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 ${
                                acc.active
                                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                                  : 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {acc.active ? (
                                <>
                                  <Ban className="w-3 h-3" />
                                  Nonaktifkan
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  Aktifkan
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDelete(acc)}
                              className="min-h-[34px] px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-semibold text-red-700 inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              Hapus
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Admin Only: Preview Visitor Logs */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    Riwayat Pratinjau ({previewLogs.length})
                  </h4>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                    Log Pengunjung
                  </span>
                </div>

                {loadingLogs ? (
                  <div className="p-4 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                    Memuat riwayat pengunjung pratinjau...
                  </div>
                ) : previewLogs.length === 0 ? (
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 text-center text-xs text-slate-500">
                    Belum ada pengunjung yang masuk melalui mode Pratinjau.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                    {previewLogs.map((log) => (
                      <div
                        key={log.id}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {log.name}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Masuk: {formatDateTime(log.enteredAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={deletingLogId === log.id}
                          onClick={() => handleDeletePreviewLog(log.id)}
                          aria-label={`Hapus catatan ${log.name}`}
                          title="Hapus catatan kunjungan"
                          className="min-w-[34px] min-h-[34px] rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 inline-flex items-center justify-center shrink-0 disabled:opacity-50"
                        >
                          {deletingLogId === log.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Logout / Exit Preview Button */}
          {isPreviewSession ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onExitPreview) {
                  onExitPreview();
                } else {
                  signOut(auth);
                }
              }}
              className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-500 text-amber-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Keluar Pratinjau
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                signOut(auth);
              }}
              className="w-full min-h-[46px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Keluar dari Akun
            </button>
          )}
        </div>
      </div>

      {/* Confirm Delete Managed Account */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl space-y-4">
            <div>
              <h4 className="text-base font-bold text-slate-900">Hapus Akses Akun?</h4>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Akun <strong>{confirmDelete.displayName}</strong> ({confirmDelete.email}) akan
                langsung dicabut aksesnya dan <strong>tidak bisa masuk</strong> ke aplikasi maupun
                database lagi.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busyUid === confirmDelete.uid}
                onClick={() => setConfirmDelete(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyUid === confirmDelete.uid}
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
              >
                {busyUid === confirmDelete.uid ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
