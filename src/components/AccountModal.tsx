import React, { useState } from 'react';
import { signOut, User } from 'firebase/auth';
import { Copy, LogOut, Shield, UserPlus, X } from 'lucide-react';
import { auth } from '../firebase';
import { addStoreMember } from '../services/storeService';
import { ADMIN_EMAIL } from '../types';

interface AccountModalProps {
  open: boolean;
  user: User;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  open,
  user,
  onClose,
  onNotify,
}) => {
  const [staffUid, setStaffUid] = useState('');
  const [staffLabel, setStaffLabel] = useState('');
  const [savingMember, setSavingMember] = useState(false);

  if (!open) return null;

  const isAdmin = user.email === ADMIN_EMAIL && user.emailVerified;

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      onNotify('success', 'UID akun berhasil disalin.');
    } catch {
      onNotify('info', `UID Anda: ${user.uid}`);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffUid.trim()) return;
    setSavingMember(true);
    try {
      await addStoreMember(user, staffUid, staffLabel || 'Petugas Toko');
      onNotify('success', 'Akses petugas toko berhasil ditambahkan.');
      setStaffUid('');
      setStaffLabel('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menambah petugas.');
    } finally {
      setSavingMember(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Akun &amp; Sinkronisasi HP</h3>
            <p className="text-xs text-slate-500">KDKMP GLAGAHARUM</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan akun"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">Email Login</span>
              <span className="text-xs font-semibold text-slate-900">{user.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">ID Akun (UID)</span>
              <button
                type="button"
                onClick={handleCopyUid}
                className="text-xs font-mono text-red-600 hover:text-red-700 inline-flex items-center gap-1"
              >
                <span className="truncate max-w-[150px]">{user.uid}</span>
                <Copy className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500 pt-1 leading-relaxed">
              Login dengan email dan password yang sama di HP lain untuk membuka stok barang
              secara otomatis.
            </p>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleAddMember}
              className="p-4 rounded-2xl border border-slate-200 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Shield className="w-4 h-4 text-red-600" />
                <span>Tambah Akses Petugas Lain (Opsional)</span>
              </div>
              <input
                type="text"
                required
                value={staffUid}
                onChange={(e) => setStaffUid(e.target.value)}
                placeholder="Tempel UID akun petugas"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <input
                type="text"
                value={staffLabel}
                onChange={(e) => setStaffLabel(e.target.value)}
                placeholder="Nama petugas (mis: Kasir Siang)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="submit"
                disabled={savingMember}
                className="w-full min-h-[42px] rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                {savingMember ? 'Menyimpan...' : 'Berikan Akses Bersama'}
              </button>
            </form>
          )}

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
        </div>
      </div>
    </div>
  );
};
