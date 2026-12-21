import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Download,
  ImageIcon,
  Landmark,
  Loader2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { formatFileSize } from '../lib/attachmentUtils';
import {
  formatDateShortId,
  formatDateTime,
  formatNumber,
  formatRupiah,
} from '../lib/formatters';
import {
  cancelCashClosing,
  fetchCashClosingAttachmentDataUrl,
  fetchCashClosingDetails,
  getDisplayAttachmentName,
  isAgrinasProofAttachment,
} from '../services/cashClosingService';
import {
  ADMIN_EMAIL,
  CashClosing,
  CashClosingAttachment,
  CashClosingExpense,
} from '../types';

interface CashClosingDetailModalProps {
  user: User;
  isStoreAuthorized: boolean;
  isReadOnly?: boolean;
  canExport?: boolean;
  closing: CashClosing | null;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const CashClosingDetailModal: React.FC<CashClosingDetailModalProps> = ({
  user,
  isStoreAuthorized,
  isReadOnly = false,
  canExport = true,
  closing,
  onClose,
  onNotify,
}) => {
  const [loading, setLoading] = useState(false);
  const [expenses, setExpenses] = useState<CashClosingExpense[]>([]);
  const [attachments, setAttachments] = useState<CashClosingAttachment[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewerLoadingId, setViewerLoadingId] = useState<string | null>(null);
  const [viewerAtt, setViewerAtt] = useState<{ name: string; dataUrl: string } | null>(null);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const isAdmin = user.email === ADMIN_EMAIL && user.emailVerified;

  useEffect(() => {
    if (!closing) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setExpenses([]);
    setAttachments([]);
    setViewerAtt(null);
    setCancelOpen(false);
    setCancelReason('');

    fetchCashClosingDetails(user, isStoreAuthorized, closing.id)
      .then((res) => {
        if (!active) return;
        setExpenses(res.expenses);
        setAttachments(res.attachments);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat detail tutup kas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [closing, user, isStoreAuthorized]);

  if (!closing) return null;

  const receiptPhotos = attachments.filter((att) => !isAgrinasProofAttachment(att.name));
  const agrinasPhotos = attachments.filter((att) => isAgrinasProofAttachment(att.name));
  const agrinasTransferred =
    typeof closing.agrinasAmount === 'number' ? closing.agrinasAmount : closing.totalOmzet;
  const agrinasDiff = closing.totalOmzet - agrinasTransferred;
  const agrinasDateTimeLabel = closing.agrinasTransferDate
    ? `${formatDateShortId(closing.agrinasTransferDate)}${
        closing.agrinasTransferTime ? ` · ${closing.agrinasTransferTime}` : ''
      }`
    : closing.totalOmzet > 0
    ? `${formatDateShortId(closing.closingDate)} (hari yang sama)`
    : '-';

  const handleOpenPhoto = async (att: CashClosingAttachment) => {
    setViewerLoadingId(att.id);
    try {
      const dataUrl = await fetchCashClosingAttachmentDataUrl(
        user,
        isStoreAuthorized,
        closing.id,
        att.id
      );
      setViewerAtt({ name: getDisplayAttachmentName(att.name), dataUrl });
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membuka foto.');
    } finally {
      setViewerLoadingId(null);
    }
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      await cancelCashClosing(user, closing.id, cancelReason);
      onNotify(
        'success',
        `Tutup kas ${formatDateShortId(closing.closingDate)} (${closing.shift}) dibatalkan.`
      );
      setCancelOpen(false);
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal membatalkan tutup kas.');
    } finally {
      setCancelling(false);
    }
  };

  const diffBadge =
    closing.diffStatus === 'pas' ? (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-extrabold">
        <CheckCircle2 className="w-3.5 h-3.5" />
        PAS
      </span>
    ) : closing.diffStatus === 'kurang' ? (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 text-red-800 text-xs font-extrabold tabular-nums">
        <AlertTriangle className="w-3.5 h-3.5" />
        KURANG {formatRupiah(Math.abs(closing.difference))}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-extrabold tabular-nums">
        <AlertTriangle className="w-3.5 h-3.5" />
        LEBIH {formatRupiah(Math.abs(closing.difference))}
      </span>
    );

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-slate-900 truncate">
              Detail Tutup Kas · {closing.shift}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-red-600" />
              Tanggal Kas: <strong className="text-slate-800">{formatDateShortId(closing.closingDate)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail"
            className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Status Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {diffBadge}
            {closing.isBackdated && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold">
                Tutup Kas Susulan
              </span>
            )}
            {closing.status === 'cancelled' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold">
                <Ban className="w-3.5 h-3.5" />
                Dibatalkan
              </span>
            )}
          </div>

          {closing.status === 'cancelled' && (
            <div className="rounded-xl bg-slate-100 border border-slate-300 p-3 text-xs text-slate-700 space-y-0.5">
              <p className="font-bold text-slate-900">
                Dibatalkan oleh {closing.cancelledByName || 'Admin'} ·{' '}
                {formatDateTime(closing.cancelledAt)}
              </p>
              {closing.cancelReason && <p>Alasan: {closing.cancelReason}</p>}
            </div>
          )}

          {/* Cashier & Audit Metadata */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
            <p className="flex items-center gap-1.5 text-slate-700">
              <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Kasir: <strong className="text-slate-900">{closing.cashierName}</strong>
                {closing.guardName ? ` · Petugas jaga: ${closing.guardName}` : ''}
              </span>
            </p>
            <p className="text-slate-600">
              Tanggal Input (Audit):{' '}
              <strong className="text-slate-900">{formatDateTime(closing.createdAt)}</strong>
            </p>
          </div>

          {/* Sales Summary */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Ringkasan Penjualan</span>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {formatNumber(closing.transactionCount)} transaksi
              </span>
            </div>
            <div className="p-3.5 grid grid-cols-2 gap-2.5 text-xs tabular-nums">
              <div className="col-span-2 flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-semibold text-slate-600">Total Omzet</span>
                <span className="text-sm font-extrabold text-red-600">
                  {formatRupiah(closing.totalOmzet)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tunai</span>
                <span className="font-bold text-slate-900">{formatRupiah(closing.totalTunai)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">QRIS</span>
                <span className="font-bold text-slate-900">{formatRupiah(closing.totalQris)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Transfer</span>
                <span className="font-bold text-slate-900">{formatRupiah(closing.totalTransfer)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Piutang / Bon</span>
                <span className="font-bold text-slate-900">{formatRupiah(closing.totalPiutang)}</span>
              </div>
            </div>
          </div>

          {/* Expenses */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Pengeluaran Hari Itu</span>
              <span className="text-xs font-bold text-red-600 tabular-nums">
                {formatRupiah(closing.totalExpense)}
              </span>
            </div>
            {loading ? (
              <div className="p-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                Memuat rincian...
              </div>
            ) : loadError ? (
              <div className="p-3.5 text-xs text-red-600">{loadError}</div>
            ) : expenses.length === 0 ? (
              <div className="p-3.5 text-xs text-slate-500">Tidak ada pengeluaran tunai dicatat.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-700">{exp.description}</span>
                    <span className="font-bold text-slate-900 tabular-nums shrink-0">
                      {formatRupiah(exp.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Reconciliation */}
          <div className="rounded-xl bg-red-50/40 border border-red-200 p-3.5 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-600">Modal Awal di Laci</span>
              <span className="font-semibold text-slate-900">{formatRupiah(closing.openingCash)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">+ Penjualan Tunai</span>
              <span className="font-semibold text-slate-900">{formatRupiah(closing.totalTunai)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">− Pengeluaran Tunai</span>
              <span className="font-semibold text-slate-900">{formatRupiah(closing.totalExpense)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-red-200 font-bold text-slate-900">
              <span>Seharusnya di Laci</span>
              <span>{formatRupiah(closing.expectedCash)}</span>
            </div>
            <div className="flex justify-between font-bold text-slate-900">
              <span>Uang Fisik Dihitung</span>
              <span>{formatRupiah(closing.actualCash)}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-red-200">
              <span className="font-bold text-slate-800">Selisih</span>
              {diffBadge}
            </div>
          </div>

          {/* Setoran ke Agrinas */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-emerald-700" />
                Setoran ke Agrinas
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                  agrinasPhotos.length > 0 || (closing.agrinasProofCount ?? 0) > 0
                    ? 'bg-emerald-200 text-emerald-900'
                    : closing.totalOmzet > 0
                    ? 'bg-amber-200 text-amber-950'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {agrinasPhotos.length > 0 || (closing.agrinasProofCount ?? 0) > 0
                  ? 'Bukti: Ada'
                  : 'Bukti: Belum ada'}
              </span>
            </div>
            <div className="p-3.5 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2 tabular-nums">
                <div className="flex flex-col">
                  <span className="text-[11px] text-slate-500">Omset Hari Itu</span>
                  <span className="font-bold text-slate-900">{formatRupiah(closing.totalOmzet)}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] text-slate-500">Sudah Ditransfer</span>
                  <span className="font-extrabold text-emerald-800">
                    {formatRupiah(agrinasTransferred)}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] text-slate-500">Selisih Setoran</span>
                  <span
                    className={`font-bold ${
                      agrinasDiff === 0
                        ? 'text-emerald-700'
                        : agrinasDiff > 0
                        ? 'text-amber-700'
                        : 'text-red-600'
                    }`}
                  >
                    {agrinasDiff === 0 ? 'Rp 0 (Lunas)' : formatRupiah(agrinasDiff)}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] text-slate-500">Waktu Transfer</span>
                  <span className="font-semibold text-slate-800">{agrinasDateTimeLabel}</span>
                </div>
              </div>

              {closing.agrinasRefNote && (
                <div className="pt-2 border-t border-emerald-200/70">
                  <p className="text-[11px] text-slate-500">Keterangan / No. Ref</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{closing.agrinasRefNote}</p>
                </div>
              )}

              <div className="pt-2 border-t border-emerald-200/70 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-700">
                  Foto Bukti Transfer ({loading ? '...' : agrinasPhotos.length})
                  {isReadOnly && (
                    <span className="ml-1.5 text-[10px] font-semibold text-amber-800">
                      (Hanya lihat)
                    </span>
                  )}
                </p>
                {loading ? (
                  <p className="text-xs text-slate-500">Memuat bukti transfer...</p>
                ) : agrinasPhotos.length === 0 ? (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    Belum ada foto bukti transfer Agrinas yang diunggah.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {agrinasPhotos.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        disabled={viewerLoadingId === att.id}
                        onClick={() => handleOpenPhoto(att)}
                        className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-emerald-200 bg-white hover:border-emerald-400 flex items-center gap-2.5 text-left transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          {viewerLoadingId === att.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ImageIcon className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {getDisplayAttachmentName(att.name)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatFileSize(att.size)} · Ketuk untuk lihat
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {closing.note && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs">
              <p className="font-bold text-slate-700 mb-1">Catatan Kasir</p>
              <p className="text-slate-600 whitespace-pre-wrap">{closing.note}</p>
            </div>
          )}

          {/* Uploaded Struk Kas Photos */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-800">
              Foto Struk Kas Harian ({loading ? closing.attachmentCount : receiptPhotos.length})
            </p>
            {loading ? (
              <p className="text-xs text-slate-500">Memuat daftar foto...</p>
            ) : receiptPhotos.length === 0 ? (
              <p className="text-xs text-slate-500">Tidak ada foto struk kas ditemukan.</p>
            ) : (
              <div className="space-y-2">
                {receiptPhotos.map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    disabled={viewerLoadingId === att.id}
                    onClick={() => handleOpenPhoto(att)}
                    className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-red-300 flex items-center justify-between gap-2.5 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                        {viewerLoadingId === att.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ImageIcon className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{att.name}</p>
                        <p className="text-[11px] text-slate-500">{formatFileSize(att.size)} · Ketuk untuk buka</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Admin Cancel Action */}
          {isAdmin && !isReadOnly && closing.status === 'active' && (
            <div className="pt-2 border-t border-slate-200">
              {!cancelOpen ? (
                <button
                  type="button"
                  onClick={() => setCancelOpen(true)}
                  className="w-full min-h-[44px] rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Ban className="w-4 h-4" />
                  Batalkan Tutup Kas (Admin)
                </button>
              ) : (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-red-900">
                    Konfirmasi Batalkan Tutup Kas?
                  </p>
                  <p className="text-[11px] text-red-800 leading-relaxed">
                    Data tidak dihapus permanen, status berubah menjadi{' '}
                    <strong>Dibatalkan</strong> sehingga tanggal &amp; shift ini bisa ditutup ulang.
                  </p>
                  <input
                    type="text"
                    maxLength={250}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Alasan pembatalan (opsional)"
                    className="w-full min-h-[40px] px-3 rounded-lg border border-red-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => setCancelOpen(false)}
                      className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleConfirmCancel}
                      className="flex-1 min-h-[40px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Ya, Batalkan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Photo Viewer */}
      {viewerAtt && (
        <div className="fixed inset-0 z-[60] bg-black/95 flex flex-col">
          <div className="h-14 px-4 flex items-center justify-between gap-3 border-b border-white/10 text-white shrink-0">
            <p className="text-xs font-semibold truncate">{viewerAtt.name}</p>
            <div className="flex items-center gap-2 shrink-0">
              {canExport && (
                <a
                  href={viewerAtt.dataUrl}
                  download={viewerAtt.name}
                  className="min-h-[38px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Unduh
                </a>
              )}
              <button
                type="button"
                onClick={() => setViewerAtt(null)}
                aria-label="Tutup foto"
                className="min-w-[38px] min-h-[38px] rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto p-3 flex items-center justify-center">
            <img
              src={viewerAtt.dataUrl}
              alt={viewerAtt.name}
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
};
