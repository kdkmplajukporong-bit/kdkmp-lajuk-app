import React, { useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Ban,
  Calendar,
  Camera,
  CheckCircle2,
  History,
  ImagePlus,
  Landmark,
  Loader2,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  isImageMime,
  MAX_ATTACHMENTS,
  prepareAttachmentFile,
  PreparedAttachment,
} from '../lib/attachmentUtils';
import { computeDiffStatus, summarizeSalesForDate } from '../lib/cashClosingUtils';
import {
  formatDateShortId,
  formatDateTime,
  formatNumber,
  formatRupiah,
  getLocalDateInput,
  getYesterdayDateInput,
} from '../lib/formatters';
import { createCashClosing, MAX_AGRINAS_PROOFS } from '../services/cashClosingService';
import {
  CASH_CLOSING_SHIFTS,
  CashClosing,
  CashClosingShift,
  Sale,
} from '../types';
import { CashClosingDetailModal } from './CashClosingDetailModal';

function getCurrentTimeInput(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

interface CashClosingViewProps {
  user: User;
  isStoreAuthorized: boolean;
  isReadOnly?: boolean;
  canExport?: boolean;
  sales: Sale[];
  cashClosings: CashClosing[];
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface DraftExpense {
  localId: string;
  description: string;
  amount: string;
}

function createExpenseRow(): DraftExpense {
  return {
    localId: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    description: '',
    amount: '',
  };
}

export const CashClosingView: React.FC<CashClosingViewProps> = ({
  user,
  isStoreAuthorized,
  isReadOnly = false,
  canExport = true,
  sales,
  cashClosings,
  onNotify,
}) => {
  const todayStr = getLocalDateInput();
  const yesterdayStr = getYesterdayDateInput();
  const cashierDisplay = (user.displayName || user.email?.split('@')[0] || 'Petugas').slice(0, 100);

  const [subTab, setSubTab] = useState<'create' | 'history'>(
    isReadOnly ? 'history' : 'create'
  );

  React.useEffect(() => {
    if (isReadOnly && subTab === 'create') {
      setSubTab('history');
    }
  }, [isReadOnly, subTab]);

  // === Tab 1: Form State ===
  const [closingDate, setClosingDate] = useState(todayStr);
  const [shift, setShift] = useState<CashClosingShift>('Full Day');
  const [guardName, setGuardName] = useState('');
  const [openingCash, setOpeningCash] = useState('');
  const [expenses, setExpenses] = useState<DraftExpense[]>([]);
  const [actualCash, setActualCash] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<PreparedAttachment[]>([]);
  const [preparingPhoto, setPreparingPhoto] = useState(false);

  // Setoran ke Agrinas state
  const [agrinasAmount, setAgrinasAmount] = useState('0');
  const [agrinasAmountEdited, setAgrinasAmountEdited] = useState(false);
  const [agrinasTransferDate, setAgrinasTransferDate] = useState(todayStr);
  const [agrinasTransferTime, setAgrinasTransferTime] = useState(() => getCurrentTimeInput());
  const [agrinasRefNote, setAgrinasRefNote] = useState('');
  const [agrinasProofs, setAgrinasProofs] = useState<PreparedAttachment[]>([]);
  const [preparingAgrinasProof, setPreparingAgrinasProof] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const agrinasCameraRef = useRef<HTMLInputElement | null>(null);
  const agrinasGalleryRef = useRef<HTMLInputElement | null>(null);

  // === Tab 2: History Filter State ===
  const [historySearch, setHistorySearch] = useState('');
  const [filterStart, setFilterStart] = useState('');
  const [filterEnd, setFilterEnd] = useState('');
  const [selectedClosing, setSelectedClosing] = useState<CashClosing | null>(null);

  const isBackdatedForm = closingDate < todayStr;
  const isFutureDate = closingDate > todayStr;

  // Duplicate active closing check for selected closingDate + shift
  const duplicateClosing = useMemo(() => {
    return (
      cashClosings.find(
        (c) =>
          c.status === 'active' &&
          c.closingDate === closingDate &&
          c.shift === shift
      ) || null
    );
  }, [cashClosings, closingDate, shift]);

  // Automatic sales summary strictly for selected closingDate
  const salesSummary = useMemo(
    () => summarizeSalesForDate(sales, closingDate),
    [sales, closingDate]
  );

  const totalExpense = useMemo(
    () =>
      expenses.reduce((sum, row) => {
        const val = Math.max(0, Number(row.amount) || 0);
        return sum + val;
      }, 0),
    [expenses]
  );

  const openingCashNum = Math.max(0, Number(openingCash) || 0);
  const actualCashNum = actualCash === '' ? NaN : Math.max(0, Number(actualCash) || 0);
  const expectedCash = openingCashNum + salesSummary.totalTunai - totalExpense;
  const hasActualCash = !Number.isNaN(actualCashNum);
  const difference = hasActualCash ? actualCashNum - expectedCash : 0;
  const diffStatus = computeDiffStatus(difference);

  // Auto-fill Agrinas transfer amount with selected date's total omzet unless edited manually
  React.useEffect(() => {
    if (!agrinasAmountEdited) {
      setAgrinasAmount(String(Math.max(0, salesSummary.totalOmzet)));
    }
  }, [salesSummary.totalOmzet, agrinasAmountEdited]);

  const agrinasAmountNum = Math.max(0, Number(agrinasAmount) || 0);
  const agrinasDiff = salesSummary.totalOmzet - agrinasAmountNum;

  const handleDateChange = (next: string) => {
    if (!next) {
      setClosingDate(todayStr);
      setAgrinasAmountEdited(false);
      return;
    }
    if (next > todayStr) {
      setClosingDate(todayStr);
      setAgrinasAmountEdited(false);
      onNotify('error', 'Tanggal tutup kas tidak boleh memilih tanggal masa depan.');
      return;
    }
    setClosingDate(next);
    setAgrinasAmountEdited(false);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    const remaining = MAX_ATTACHMENTS - photos.length;
    if (remaining <= 0) {
      onNotify('error', `Maksimal ${MAX_ATTACHMENTS} foto struk kas harian.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      onNotify('info', `Hanya ${remaining} foto pertama yang ditambahkan (maks ${MAX_ATTACHMENTS} foto).`);
    }

    setPreparingPhoto(true);
    try {
      const prepared: PreparedAttachment[] = [];
      for (const file of toProcess) {
        if (!isImageMime(file.type)) {
          onNotify('error', `"${file.name}" bukan file foto. Gunakan JPG atau PNG.`);
          continue;
        }
        const item = await prepareAttachmentFile(file);
        prepared.push(item);
      }
      if (prepared.length > 0) {
        setPhotos((prev) => [...prev, ...prepared].slice(0, MAX_ATTACHMENTS));
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setPreparingPhoto(false);
    }
  };

  const handleRemovePhoto = (localId: string) => {
    setPhotos((prev) => prev.filter((p) => p.localId !== localId));
  };

  const handleAgrinasProofSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    const remaining = MAX_AGRINAS_PROOFS - agrinasProofs.length;
    if (remaining <= 0) {
      onNotify('error', `Maksimal ${MAX_AGRINAS_PROOFS} foto bukti transfer Agrinas.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      onNotify(
        'info',
        `Hanya ${remaining} foto bukti transfer pertama yang ditambahkan (maks ${MAX_AGRINAS_PROOFS} foto).`
      );
    }

    setPreparingAgrinasProof(true);
    try {
      const prepared: PreparedAttachment[] = [];
      for (const file of toProcess) {
        if (!isImageMime(file.type)) {
          onNotify('error', `"${file.name}" bukan file foto. Gunakan JPG atau PNG.`);
          continue;
        }
        const item = await prepareAttachmentFile(file);
        prepared.push(item);
      }
      if (prepared.length > 0) {
        setAgrinasProofs((prev) => [...prev, ...prepared].slice(0, MAX_AGRINAS_PROOFS));
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses foto bukti transfer.');
    } finally {
      setPreparingAgrinasProof(false);
    }
  };

  const handleRemoveAgrinasProof = (localId: string) => {
    setAgrinasProofs((prev) => prev.filter((p) => p.localId !== localId));
  };

  const handleAddExpense = () => {
    setExpenses((prev) => [...prev, createExpenseRow()]);
  };

  const handleUpdateExpense = (
    localId: string,
    field: 'description' | 'amount',
    value: string
  ) => {
    setExpenses((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveExpense = (localId: string) => {
    setExpenses((prev) => prev.filter((row) => row.localId !== localId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;

    const latestToday = getLocalDateInput();
    if (!closingDate || closingDate > latestToday) {
      onNotify('error', 'Tanggal tutup kas tidak boleh memilih tanggal masa depan.');
      return;
    }

    if (duplicateClosing) {
      onNotify(
        'error',
        `Kas tanggal ini shift ini sudah ditutup oleh ${duplicateClosing.cashierName} pada ${formatDateTime(duplicateClosing.createdAt)}.`
      );
      return;
    }

    if (!hasActualCash) {
      onNotify('error', 'Isi Uang Fisik Dihitung terlebih dahulu.');
      return;
    }

    if (photos.length === 0) {
      onNotify('error', 'Upload minimal 1 foto struk kas harian sebelum menyimpan.');
      return;
    }

    if (diffStatus !== 'pas' && note.trim().length === 0) {
      onNotify('error', 'Catatan kasir wajib diisi karena ada selisih kurang / lebih.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const expensePayload = expenses
        .map((row) => ({
          description: row.description.trim(),
          amount: Math.max(0, Number(row.amount) || 0),
        }))
        .filter((row) => row.description.length > 0 && row.amount > 0);

      const { attachmentFailed } = await createCashClosing(user, isStoreAuthorized, {
        closingDate,
        shift,
        guardName,
        openingCash: openingCashNum,
        summary: salesSummary,
        expenses: expensePayload,
        actualCash: actualCashNum,
        note,
        attachments: photos,
        agrinasAmount: agrinasAmountNum,
        agrinasTransferDate,
        agrinasTransferTime,
        agrinasRefNote,
        agrinasProofs,
      });

      if (attachmentFailed) {
        onNotify(
          'info',
          `Tutup kas ${formatDateShortId(closingDate)} tersimpan, namun sebagian foto gagal diunggah.`
        );
      } else {
        onNotify(
          'success',
          `Tutup kas tanggal ${formatDateShortId(closingDate)} (${shift}) berhasil disimpan.`
        );
      }

      // Reset form & move to history tab
      setGuardName('');
      setOpeningCash('');
      setExpenses([]);
      setActualCash('');
      setNote('');
      setPhotos([]);
      setAgrinasAmountEdited(false);
      setAgrinasTransferDate(getLocalDateInput());
      setAgrinasTransferTime(getCurrentTimeInput());
      setAgrinasRefNote('');
      setAgrinasProofs([]);
      setSubTab('history');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan tutup kas.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  // Filtered history list
  const filteredClosings = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const start = filterStart && filterEnd && filterStart > filterEnd ? filterEnd : filterStart;
    const end = filterStart && filterEnd && filterStart > filterEnd ? filterStart : filterEnd;

    return cashClosings.filter((c) => {
      if (start && c.closingDate < start) return false;
      if (end && c.closingDate > end) return false;
      if (!q) return true;
      return (
        c.cashierName.toLowerCase().includes(q) ||
        (c.guardName || '').toLowerCase().includes(q) ||
        c.shift.toLowerCase().includes(q)
      );
    });
  }, [cashClosings, historySearch, filterStart, filterEnd]);

  const activeCount = useMemo(
    () => cashClosings.filter((c) => c.status === 'active').length,
    [cashClosings]
  );

  return (
    <div className="space-y-4">
      {/* Header & 2-Tab Switch */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Tutup Kas Harian</h2>
              <p className="text-xs text-slate-500">
                Rekonsiliasi laci otomatis dari penjualan &amp; bukti foto
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-slate-500 tabular-nums shrink-0">
            {formatNumber(activeCount)} arsip
          </span>
        </div>

        {isReadOnly ? (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
            Mode Pratinjau — Anda hanya dapat melihat riwayat tutup kas dan foto struk kas harian
            tanpa dapat menambah atau membatalkan laporan.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSubTab('create')}
              className={`min-h-[42px] px-3 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                subTab === 'create'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plus className="w-4 h-4" />
              Buat Tutup Kas
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`min-h-[42px] px-3 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                subTab === 'history'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" />
              Riwayat Tutup Kas
            </button>
          </div>
        )}
      </section>

      {/* === TAB 1: BUAT TUTUP KAS === */}
      {!isReadOnly && subTab === 'create' && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1 & 2. Tanggal Kas & Shift */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div
              className={`rounded-2xl border p-3.5 space-y-3 ${
                isBackdatedForm
                  ? 'bg-amber-50/70 border-amber-300'
                  : 'bg-red-50/40 border-red-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="closing-date-input"
                  className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
                >
                  <Calendar className={`w-4 h-4 ${isBackdatedForm ? 'text-amber-600' : 'text-red-600'}`} />
                  Tanggal Kas / Tutup Kas
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDateChange(todayStr)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border ${
                      closingDate === todayStr
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateChange(yesterdayStr)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border ${
                      closingDate === yesterdayStr
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Kemarin
                  </button>
                </div>
              </div>

              <input
                id="closing-date-input"
                type="date"
                required
                max={todayStr}
                value={closingDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className={`w-full min-h-[52px] px-3.5 rounded-xl border bg-white text-base font-bold text-slate-900 focus:outline-none focus:ring-2 ${
                  isBackdatedForm
                    ? 'border-amber-400 focus:ring-amber-400'
                    : 'border-red-300 focus:ring-red-500'
                }`}
              />

              {isBackdatedForm && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-amber-900 text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded-md bg-amber-400 text-amber-950 font-extrabold text-[11px] mr-1.5">
                      Tutup Kas Susulan
                    </span>
                    Laporan masuk tanggal <strong>{formatDateShortId(closingDate)}</strong>; tanggal input hari ini dicatat untuk audit.
                  </div>
                </div>
              )}
              {isFutureDate && (
                <p className="text-xs font-semibold text-red-600">
                  Tidak boleh memilih tanggal masa depan.
                </p>
              )}
            </div>

            {/* Shift Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Shift *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CASH_CLOSING_SHIFTS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setShift(opt)}
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold transition-colors ${
                      shift === opt
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Duplicate Date+Shift Warning */}
            {duplicateClosing && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-300 p-3.5 flex items-start gap-2.5 text-red-900"
              >
                <Ban className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <p className="font-extrabold">
                    Kas tanggal ini shift ini sudah ditutup oleh {duplicateClosing.cashierName} pada{' '}
                    {formatDateTime(duplicateClosing.createdAt)}
                  </p>
                  <p className="text-red-700 mt-0.5">
                    Tidak dapat menyimpan tutup kas ganda. Hubungi admin untuk membatalkan tutup kas lama di tab Riwayat jika perlu menutup ulang.
                  </p>
                </div>
              </div>
            )}

            {/* 3. Nama Kasir & Petugas Jaga */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Kasir (Otomatis)
                </label>
                <input
                  type="text"
                  readOnly
                  value={cashierDisplay}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Petugas Jaga (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={guardName}
                  onChange={(e) => setGuardName(e.target.value)}
                  placeholder="Jika berbeda dari akun login"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            {/* 4. Modal Awal di Laci */}
            <div>
              <label
                htmlFor="opening-cash-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Modal Awal di Laci (Uang Receh Awal)
              </label>
              <input
                id="opening-cash-input"
                type="number"
                min={0}
                step="any"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                placeholder="Contoh: 200000"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-base font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              {openingCashNum > 0 && (
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  = {formatRupiah(openingCashNum)}
                </p>
              )}
            </div>
          </section>

          {/* 5. Ringkasan Otomatis dari Penjualan Tanggal Kas */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Ringkasan Penjualan ({formatDateShortId(closingDate)})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Dihitung otomatis dari transaksi tanggal kas (default Tunai)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold tabular-nums">
                {formatNumber(salesSummary.transactionCount)} transaksi
              </span>
            </div>

            {salesSummary.backdatedCount > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
                Termasuk {salesSummary.backdatedCount} penjualan susulan dengan tanggal penjualan{' '}
                {formatDateShortId(closingDate)}.
              </div>
            )}

            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold text-red-900">Total Omzet Penjualan</span>
              <span className="text-lg font-extrabold text-red-600 font-mono tabular-nums">
                {formatRupiah(salesSummary.totalOmzet)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 font-semibold">Total Tunai</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {formatRupiah(salesSummary.totalTunai)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 font-semibold">Total QRIS</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {formatRupiah(salesSummary.totalQris)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 font-semibold">Total Transfer</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {formatRupiah(salesSummary.totalTransfer)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-[11px] text-slate-500 font-semibold">Piutang / Bon</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {formatRupiah(salesSummary.totalPiutang)}
                </p>
                <p className="text-[10px] text-slate-400">Tidak masuk uang fisik</p>
              </div>
            </div>
          </section>

          {/* 6. Pengeluaran Hari Itu */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Pengeluaran Hari Itu</h3>
                <p className="text-[11px] text-slate-500">Contoh: beli plastik, bensin, es batu</p>
              </div>
              <button
                type="button"
                onClick={handleAddExpense}
                className="min-h-[38px] px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Baris
              </button>
            </div>

            {expenses.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Belum ada pengeluaran tunai. Tekan &quot;Tambah Baris&quot; jika ada.
              </p>
            ) : (
              <div className="space-y-2.5">
                {expenses.map((row, idx) => (
                  <div key={row.localId} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={150}
                      value={row.description}
                      onChange={(e) => handleUpdateExpense(row.localId, 'description', e.target.value)}
                      placeholder={`Keterangan #${idx + 1}`}
                      className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={row.amount}
                      onChange={(e) => handleUpdateExpense(row.localId, 'amount', e.target.value)}
                      placeholder="Rp"
                      className="w-28 sm:w-32 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveExpense(row.localId)}
                      aria-label="Hapus pengeluaran"
                      className="min-w-[40px] min-h-[44px] rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">Total Pengeluaran Tunai</span>
              <span className="text-sm font-extrabold text-slate-900 font-mono tabular-nums">
                {formatRupiah(totalExpense)}
              </span>
            </div>
          </section>

          {/* 7, 8, 9. Uang Fisik, Seharusnya & Selisih */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Modal Awal + Penjualan Tunai − Pengeluaran</span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-sm font-bold text-slate-800">Seharusnya di Laci</span>
                <span className="text-lg font-extrabold text-slate-900 font-mono">
                  {formatRupiah(expectedCash)}
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="actual-cash-input"
                className="block text-xs font-bold text-slate-800 mb-1.5"
              >
                Uang Fisik Dihitung *
              </label>
              <input
                id="actual-cash-input"
                type="number"
                required
                min={0}
                step="any"
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                placeholder="Isi hasil hitung uang asli di laci"
                className="w-full min-h-[52px] px-3.5 rounded-xl border border-red-300 text-lg font-mono font-extrabold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              {hasActualCash && (
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  = {formatRupiah(actualCashNum)}
                </p>
              )}
            </div>

            {/* Selisih Banner */}
            {hasActualCash && (
              <div
                role="status"
                className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                  diffStatus === 'pas'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : diffStatus === 'kurang'
                    ? 'bg-red-50 border-red-300 text-red-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <div>
                  <p className="text-xs font-semibold opacity-80">Selisih (Fisik − Seharusnya)</p>
                  <p className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
                    {diffStatus === 'pas'
                      ? 'PAS'
                      : diffStatus === 'kurang'
                      ? `KURANG ${formatRupiah(Math.abs(difference))}`
                      : `LEBIH ${formatRupiah(Math.abs(difference))}`}
                  </p>
                </div>
                {diffStatus === 'pas' ? (
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
                ) : diffStatus === 'kurang' ? (
                  <AlertTriangle className="w-8 h-8 text-red-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-8 h-8 text-amber-600 shrink-0" />
                )}
              </div>
            )}
          </section>

          {/* 10. Upload Foto Struk Kas Harian (WAJIB 1-5) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Foto Struk Kas Harian <span className="text-red-600">*</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Wajib minimal 1 foto (maks {MAX_ATTACHMENTS}): struk kasir, bukti QRIS/EDC, foto uang di laci, atau catatan tangan.
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums shrink-0 ${
                  photos.length > 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-700'
                }`}
              >
                {photos.length}/{MAX_ATTACHMENTS}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={preparingPhoto || photos.length >= MAX_ATTACHMENTS}
                onClick={() => cameraRef.current?.click()}
                className="min-h-[46px] px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                Ambil Foto
              </button>
              <button
                type="button"
                disabled={preparingPhoto || photos.length >= MAX_ATTACHMENTS}
                onClick={() => galleryRef.current?.click()}
                className="min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <ImagePlus className="w-4 h-4 text-red-600" />
                Pilih Galeri
              </button>
            </div>

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelect}
              className="hidden"
            />
            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoSelect}
              className="hidden"
            />

            {preparingPhoto && (
              <p className="text-xs text-slate-600 inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-red-600" />
                Mengompres foto...
              </p>
            )}

            {photos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 pt-1">
                {photos.map((photo) => (
                  <div
                    key={photo.localId}
                    className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-100 aspect-square"
                  >
                    <img
                      src={photo.dataUrl}
                      alt={photo.name}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo.localId)}
                      aria-label={`Hapus ${photo.name}`}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <div className="absolute bottom-0 inset-x-0 bg-black/55 px-1.5 py-0.5 text-[9px] text-white truncate">
                      {formatFileSize(photo.size)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 11. Setoran ke Agrinas */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                  <Landmark className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Setoran ke Agrinas</h3>
                  <p className="text-[11px] text-slate-500">
                    Otomatis sama dengan omset hari ini (bisa diubah jika berbeda)
                  </p>
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                  agrinasProofs.length > 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : salesSummary.totalOmzet > 0
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {agrinasProofs.length > 0 ? `Bukti: Ada (${agrinasProofs.length})` : 'Bukti: Belum ada'}
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="agrinas-amount-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Jumlah Ditransfer
                </label>
                {agrinasAmountEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setAgrinasAmountEdited(false);
                      setAgrinasAmount(String(Math.max(0, salesSummary.totalOmzet)));
                    }}
                    className="text-[11px] font-bold text-red-600 hover:underline"
                  >
                    Samakan Omset ({formatRupiah(salesSummary.totalOmzet)})
                  </button>
                )}
              </div>
              <input
                id="agrinas-amount-input"
                type="number"
                min={0}
                step="any"
                value={agrinasAmount}
                onChange={(e) => {
                  setAgrinasAmountEdited(true);
                  setAgrinasAmount(e.target.value);
                }}
                placeholder="Otomatis terisi total omset"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-300 text-base font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] tabular-nums">
                <span className="text-slate-500">= {formatRupiah(agrinasAmountNum)}</span>
                <span
                  className={`font-bold ${
                    agrinasDiff === 0
                      ? 'text-emerald-700'
                      : agrinasDiff > 0
                      ? 'text-amber-700'
                      : 'text-red-600'
                  }`}
                >
                  {agrinasDiff === 0
                    ? 'Selisih: Rp 0 (Sesuai Omset)'
                    : agrinasDiff > 0
                    ? `Selisih belum ditransfer: ${formatRupiah(agrinasDiff)}`
                    : `Lebih transfer: ${formatRupiah(Math.abs(agrinasDiff))}`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="agrinas-date-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Tanggal Transfer
                </label>
                <input
                  id="agrinas-date-input"
                  type="date"
                  value={agrinasTransferDate}
                  onChange={(e) => setAgrinasTransferDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <div>
                <label
                  htmlFor="agrinas-time-input"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Jam Transfer
                </label>
                <input
                  id="agrinas-time-input"
                  type="time"
                  value={agrinasTransferTime}
                  onChange={(e) => setAgrinasTransferTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  Foto Bukti Transfer <span className="text-slate-400 font-normal">(Maks {MAX_AGRINAS_PROOFS})</span>
                </p>
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                  {agrinasProofs.length}/{MAX_AGRINAS_PROOFS}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={preparingAgrinasProof || agrinasProofs.length >= MAX_AGRINAS_PROOFS}
                  onClick={() => agrinasCameraRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-4 h-4" />
                  Foto Bukti
                </button>
                <button
                  type="button"
                  disabled={preparingAgrinasProof || agrinasProofs.length >= MAX_AGRINAS_PROOFS}
                  onClick={() => agrinasGalleryRef.current?.click()}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <ImagePlus className="w-4 h-4 text-emerald-600" />
                  Pilih Galeri
                </button>
              </div>

              <input
                ref={agrinasCameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleAgrinasProofSelect}
                className="hidden"
              />
              <input
                ref={agrinasGalleryRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleAgrinasProofSelect}
                className="hidden"
              />

              {preparingAgrinasProof && (
                <p className="text-xs text-slate-600 inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  Mengompres foto bukti transfer...
                </p>
              )}

              {agrinasProofs.length > 0 && (
                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  {agrinasProofs.map((proof) => (
                    <div
                      key={proof.localId}
                      className="relative rounded-xl border border-emerald-200 overflow-hidden bg-slate-100 aspect-square"
                    >
                      <img
                        src={proof.dataUrl}
                        alt={proof.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveAgrinasProof(proof.localId)}
                        aria-label={`Hapus bukti ${proof.name}`}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <div className="absolute bottom-0 inset-x-0 bg-black/55 px-1.5 py-0.5 text-[9px] text-white truncate">
                        {formatFileSize(proof.size)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="agrinas-ref-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Keterangan / Nomor Referensi Transfer{' '}
                <span className="text-slate-400 font-normal">(Opsional)</span>
              </label>
              <input
                id="agrinas-ref-input"
                type="text"
                maxLength={250}
                value={agrinasRefNote}
                onChange={(e) => setAgrinasRefNote(e.target.value)}
                placeholder="Contoh: BRImo Ref 1234567890"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </section>

          {/* 12. Catatan Kasir */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2">
            <label
              htmlFor="closing-note-input"
              className="block text-xs font-bold text-slate-800"
            >
              Catatan Kasir{' '}
              {hasActualCash && diffStatus !== 'pas' ? (
                <span className="text-red-600">(Wajib karena ada selisih *)</span>
              ) : (
                <span className="text-slate-400 font-normal">(Opsional)</span>
              )}
            </label>
            <textarea
              id="closing-note-input"
              rows={3}
              maxLength={500}
              required={hasActualCash && diffStatus !== 'pas'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                hasActualCash && diffStatus !== 'pas'
                  ? 'Jelaskan penyebab selisih kurang / lebih...'
                  : 'Tambahkan catatan serah terima shift jika perlu'
              }
              className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </section>

          {/* 13. Submit Button */}
          <button
            type="submit"
            disabled={
              submitting ||
              preparingPhoto ||
              preparingAgrinasProof ||
              Boolean(duplicateClosing) ||
              isFutureDate
            }
            className="w-full min-h-[52px] rounded-2xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-extrabold shadow-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Menyimpan Tutup Kas...
              </>
            ) : (
              'Simpan Tutup Kas'
            )}
          </button>
        </form>
      )}

      {/* === TAB 2: RIWAYAT TUTUP KAS === */}
      {subTab === 'history' && (
        <section className="space-y-3">
          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari nama kasir, petugas jaga, atau shift..."
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dari Tanggal Kas
                </label>
                <input
                  type="date"
                  value={filterStart}
                  onChange={(e) => setFilterStart(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sampai Tanggal Kas
                </label>
                <input
                  type="date"
                  value={filterEnd}
                  onChange={(e) => setFilterEnd(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>
            </div>
            {(filterStart || filterEnd || historySearch) && (
              <button
                type="button"
                onClick={() => {
                  setFilterStart('');
                  setFilterEnd('');
                  setHistorySearch('');
                }}
                className="text-xs font-bold text-red-600 hover:underline"
              >
                Reset Filter
              </button>
            )}
          </div>

          {/* Closing List */}
          {filteredClosings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              Belum ada riwayat tutup kas pada filter ini.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredClosings.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedClosing(item)}
                  className={`w-full text-left bg-white border rounded-2xl p-4 space-y-3 transition-colors hover:border-red-300 ${
                    item.status === 'cancelled'
                      ? 'border-slate-200 opacity-75'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-slate-900">
                          {formatDateShortId(item.closingDate)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">
                          {item.shift}
                        </span>
                        {item.isBackdated && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                            Susulan
                          </span>
                        )}
                        {item.status === 'cancelled' && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[10px] font-bold">
                            Dibatalkan
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        Kasir: <strong className="text-slate-700">{item.cashierName}</strong>
                        {item.guardName ? ` (${item.guardName})` : ''}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {item.diffStatus === 'pas' ? (
                        <span className="inline-block px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                          PAS
                        </span>
                      ) : item.diffStatus === 'kurang' ? (
                        <span className="inline-block px-2 py-1 rounded-lg bg-red-100 text-red-800 text-[11px] font-extrabold tabular-nums">
                          KURANG {formatRupiah(Math.abs(item.difference))}
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-extrabold tabular-nums">
                          LEBIH {formatRupiah(Math.abs(item.difference))}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums border-t border-slate-100 pt-2.5">
                    <div>
                      <p className="text-slate-400">Omzet</p>
                      <p className="font-bold text-slate-900 truncate">{formatRupiah(item.totalOmzet)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Tunai</p>
                      <p className="font-bold text-slate-900 truncate">{formatRupiah(item.totalTunai)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">QRIS</p>
                      <p className="font-bold text-slate-900 truncate">{formatRupiah(item.totalQris)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Transfer</p>
                      <p className="font-bold text-slate-900 truncate">{formatRupiah(item.totalTransfer)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Pengeluaran</p>
                      <p className="font-bold text-red-600 truncate">{formatRupiah(item.totalExpense)}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">Uang Fisik</p>
                      <p className="font-bold text-slate-900 truncate">{formatRupiah(item.actualCash)}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>Diinput: {formatDateTime(item.createdAt)}</span>
                      {item.totalOmzet > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                            (item.agrinasProofCount ?? 0) > 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {(item.agrinasProofCount ?? 0) > 0
                            ? 'Bukti Agrinas: Ada'
                            : 'Bukti Agrinas: Belum ada'}
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-red-600">
                      {item.attachmentCount + (item.agrinasProofCount ?? 0)} foto · Detail →
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Detail Modal */}
      <CashClosingDetailModal
        user={user}
        isStoreAuthorized={isStoreAuthorized}
        isReadOnly={isReadOnly}
        canExport={canExport}
        closing={selectedClosing}
        onClose={() => setSelectedClosing(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
