import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Clock,
  Loader2,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import {
  formatDateShortId,
  formatDateTime,
  formatNumber,
  formatRupiah,
  getCurrentTimeInput,
  getLocalDateInput,
  getSaleDateString,
  getYesterdayDateInput,
  isBackdatedSale,
} from '../lib/formatters';
import { RecordSaleOptions } from '../services/storeService';
import { CashClosing, Product, Sale, StockSource } from '../types';

interface SalesViewProps {
  products: Product[];
  sales: Sale[];
  cashClosings?: CashClosing[];
  isAdmin: boolean;
  onRecordSale: (
    product: Product,
    qty: number,
    stockSource: StockSource,
    note: string,
    options?: RecordSaleOptions
  ) => Promise<void>;
  onDeleteSale: (sale: Sale) => Promise<void>;
  onOpenScanner: (onDetected: (code: string) => void) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type HistoryFilterMode = 'today' | 'yesterday' | 'range' | 'all';

export const SalesView: React.FC<SalesViewProps> = ({
  products,
  sales,
  cashClosings = [],
  isAdmin,
  onRecordSale,
  onDeleteSale,
  onOpenScanner,
  onNotify,
}) => {
  const todayStr = getLocalDateInput();
  const yesterdayStr = getYesterdayDateInput();

  // Sale date & time (top of cashier form)
  const [saleDate, setSaleDate] = useState(todayStr);
  const [saleTime, setSaleTime] = useState(() => getCurrentTimeInput());

  // Product form states
  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [stockSource, setStockSource] = useState<StockSource>('display');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  // Admin confirmation modal when current stock < qty sold
  const [shortStockModalOpen, setShortStockModalOpen] = useState(false);

  // History filter states
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterMode>('today');
  const [rangeStart, setRangeStart] = useState(yesterdayStr);
  const [rangeEnd, setRangeEnd] = useState(todayStr);

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<Sale | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isBackdatedForm = saleDate < todayStr;
  const isFutureDate = saleDate > todayStr;

  const closedDateMatch = useMemo(() => {
    return (
      cashClosings.find(
        (c) => c.status === 'active' && c.closingDate === saleDate
      ) || null
    );
  }, [cashClosings, saleDate]);

  const matchingProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
    );
  }, [products, search]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const availableStock = selectedProduct
    ? stockSource === 'display'
      ? selectedProduct.stokDisplay
      : selectedProduct.stokGudang
    : 0;

  const isStockInsufficient = Boolean(selectedProduct) && qty > availableStock;
  const stockShortfall = isStockInsufficient ? qty - availableStock : 0;

  const filteredSales = useMemo(() => {
    if (historyFilter === 'today') {
      return sales.filter((s) => getSaleDateString(s) === todayStr);
    }
    if (historyFilter === 'yesterday') {
      return sales.filter((s) => getSaleDateString(s) === yesterdayStr);
    }
    if (historyFilter === 'range') {
      const start = rangeStart && rangeEnd && rangeStart > rangeEnd ? rangeEnd : rangeStart;
      const end = rangeStart && rangeEnd && rangeStart > rangeEnd ? rangeStart : rangeEnd;
      return sales.filter((s) => {
        const d = getSaleDateString(s);
        if (!d) return false;
        if (start && d < start) return false;
        if (end && d > end) return false;
        return true;
      });
    }
    return sales;
  }, [sales, historyFilter, todayStr, yesterdayStr, rangeStart, rangeEnd]);

  const totalRevenue = useMemo(
    () => filteredSales.reduce((acc, s) => acc + s.total, 0),
    [filteredSales]
  );

  const totalProfit = useMemo(
    () => filteredSales.reduce((acc, s) => acc + s.profit, 0),
    [filteredSales]
  );

  const handleDateChange = (nextDate: string) => {
    if (!nextDate) {
      setSaleDate(todayStr);
      return;
    }
    if (nextDate > todayStr) {
      setSaleDate(todayStr);
      onNotify('error', 'Tanggal penjualan tidak boleh memilih tanggal masa depan / besok.');
      return;
    }
    setSaleDate(nextDate);
  };

  const handleBarcodeMatch = (code: string) => {
    setSearch(code);
    const exact = products.find(
      (p) => p.barcode.trim().toLowerCase() === code.trim().toLowerCase()
    );
    if (exact) {
      setSelectedProductId(exact.id);
      setQty(1);
      onNotify('success', `Barang dipilih: ${exact.name}`);
    } else {
      onNotify('info', `Barcode "${code}" tidak cocok persis dengan barang yang ada.`);
    }
  };

  const executeSaveSale = async (allowInsufficientStock: boolean) => {
    if (!selectedProduct) return;
    if (submitLockRef.current) return;

    const latestToday = getLocalDateInput();
    if (saleDate > latestToday) {
      onNotify('error', 'Tanggal penjualan tidak boleh memilih tanggal masa depan / besok.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await onRecordSale(selectedProduct, qty, stockSource, note, {
        saleDate,
        saleTime,
        allowInsufficientStock,
      });

      const tanggalLabel = formatDateShortId(saleDate);
      onNotify(
        'success',
        `Penjualan tanggal ${tanggalLabel} tersimpan, stok sudah dikurangi`
      );
      setShortStockModalOpen(false);
      setQty(1);
      setNote('');

      // Sync filter so the saved transaction is immediately visible in its report date
      if (saleDate === latestToday) {
        setHistoryFilter('today');
        setSaleTime(getCurrentTimeInput());
      } else if (saleDate === yesterdayStr) {
        setHistoryFilter('yesterday');
      } else {
        setRangeStart(saleDate);
        setRangeEnd(saleDate);
        setHistoryFilter('range');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mencatat penjualan.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitLockRef.current) return;

    const latestToday = getLocalDateInput();
    if (!saleDate || saleDate > latestToday) {
      onNotify('error', 'Tanggal penjualan tidak boleh memilih tanggal masa depan / besok.');
      return;
    }

    if (!selectedProduct) {
      onNotify('error', 'Pilih barang yang terjual terlebih dahulu.');
      return;
    }

    if (!Number.isFinite(qty) || qty < 1) {
      onNotify('error', 'Jumlah terjual minimal 1.');
      return;
    }

    if (qty > availableStock) {
      setShortStockModalOpen(true);
      return;
    }

    await executeSaveSale(false);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteSale(confirmDelete);
      onNotify('success', 'Catatan penjualan dihapus.');
      setConfirmDelete(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus penjualan.');
    } finally {
      setDeleting(false);
    }
  };

  const historyLabel = useMemo(() => {
    if (historyFilter === 'today') return `Hari Ini (${formatDateShortId(todayStr)})`;
    if (historyFilter === 'yesterday') return `Kemarin (${formatDateShortId(yesterdayStr)})`;
    if (historyFilter === 'range') {
      const start = rangeStart && rangeEnd && rangeStart > rangeEnd ? rangeEnd : rangeStart;
      const end = rangeStart && rangeEnd && rangeStart > rangeEnd ? rangeStart : rangeEnd;
      if (start && end) {
        return start === end
          ? formatDateShortId(start)
          : `${formatDateShortId(start)} – ${formatDateShortId(end)}`;
      }
      return 'Rentang Tanggal';
    }
    return 'Semua Tanggal';
  }, [historyFilter, todayStr, yesterdayStr, rangeStart, rangeEnd]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Record Sale Card */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Catat Penjualan</h2>
            <p className="text-xs text-slate-500">Otomatis memotong stok Display / Gudang</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 1. Menu Tanggal & Jam Penjualan (Paling Atas, Besar & Nyaman di HP) */}
          <div
            className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
              isBackdatedForm
                ? 'bg-amber-50/70 border-amber-300'
                : 'bg-red-50/40 border-red-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sale-date-input"
                className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Calendar className={`w-4 h-4 ${isBackdatedForm ? 'text-amber-600' : 'text-red-600'}`} />
                Tanggal Penjualan
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSaleDate(todayStr)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                    saleDate === todayStr
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setSaleDate(yesterdayStr)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                    saleDate === yesterdayStr
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Kemarin
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7">
                <input
                  id="sale-date-input"
                  type="date"
                  required
                  max={todayStr}
                  value={saleDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className={`w-full min-h-[52px] px-3.5 rounded-xl border bg-white text-base font-bold text-slate-900 focus:outline-none focus:ring-2 ${
                    isBackdatedForm
                      ? 'border-amber-400 focus:ring-amber-400'
                      : 'border-red-300 focus:ring-red-500'
                  }`}
                />
              </div>
              <div className="sm:col-span-5 relative">
                <label htmlFor="sale-time-input" className="sr-only">
                  Jam Penjualan (opsional)
                </label>
                <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="sale-time-input"
                  type="time"
                  value={saleTime}
                  onChange={(e) => setSaleTime(e.target.value)}
                  aria-label="Jam Penjualan (opsional)"
                  className="w-full min-h-[52px] pl-9 pr-3 rounded-xl border border-slate-300 bg-white text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-600 flex items-center justify-between gap-2">
              <span>Dipilih: <strong className="text-slate-900">{formatDateShortId(saleDate)}</strong></span>
              <span className="text-slate-500">Jam (opsional)</span>
            </p>

            {/* Automatic Yellow Badge when Backdated */}
            {isBackdatedForm && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2.5 text-amber-900"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-amber-400/90 text-amber-950 font-extrabold text-[11px] mr-1.5">
                    Penjualan Susulan
                  </span>
                  <span>
                    Transaksi masuk laporan <strong>{formatDateShortId(saleDate)}</strong>,
                    sedangkan tanggal input hari ini tetap tersimpan untuk audit.
                  </span>
                </div>
              </div>
            )}

            {isFutureDate && (
              <p className="text-xs font-semibold text-red-600">
                Tidak boleh memilih tanggal masa depan / besok.
              </p>
            )}

            {closedDateMatch && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-300 px-3 py-2.5 text-red-900"
              >
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <strong>Peringatan Tutup Kas:</strong> Kas tanggal{' '}
                  <strong>{formatDateShortId(saleDate)}</strong> ({closedDateMatch.shift}) sudah
                  ditutup oleh <strong>{closedDateMatch.cashierName}</strong>.{' '}
                  {isAdmin
                    ? 'Sebagai admin, pastikan tutup kas tanggal ini disesuaikan atau dibatalkan dulu jika perlu.'
                    : 'Harap lapor ke admin karena transaksi ini masuk ke tanggal kas yang sudah terkunci.'}
                </div>
              </div>
            )}
          </div>

          {/* Search + Scan */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari barang atau barcode..."
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <button
              type="button"
              onClick={() => onOpenScanner(handleBarcodeMatch)}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Camera className="w-4 h-4 text-red-600" />
              Scan
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Pilih Barang *
            </label>
            <select
              required
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setQty(1);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              <option value="">-- Pilih Barang ({matchingProducts.length}) --</option>
              {matchingProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatRupiah(p.hargaJual)} (D:{p.stokDisplay} | G:{p.stokGudang})
                </option>
              ))}
            </select>
          </div>

          {/* Stock Source Switch */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Ambil dari Stok
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStockSource('display')}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                  stockSource === 'display'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Stok Display ({selectedProduct ? selectedProduct.stokDisplay : 0})
              </button>
              <button
                type="button"
                onClick={() => setStockSource('gudang')}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                  stockSource === 'gudang'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Stok Gudang ({selectedProduct ? selectedProduct.stokGudang : 0})
              </button>
            </div>
          </div>

          {/* Qty Stepper (allows qty > stock to trigger admin warning/confirmation) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jumlah Terjual
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Kurangi jumlah"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                max={1000000}
                value={qty}
                onChange={(e) => setQty(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className={`flex-1 min-h-[44px] text-center rounded-xl border text-base font-mono font-bold tabular-nums focus:outline-none focus:ring-2 ${
                  isStockInsufficient
                    ? 'border-amber-400 bg-amber-50/60 focus:ring-amber-400 text-amber-900'
                    : 'border-slate-300 focus:ring-red-500'
                }`}
              />
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(1000000, q + 1))}
                aria-label="Tambah jumlah"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {isStockInsufficient && (
              <p className="mt-1.5 text-xs font-semibold text-amber-800 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                Stok {stockSource === 'display' ? 'Display' : 'Gudang'} saat ini {availableStock} (kurang {stockShortfall} unit). Perlu konfirmasi admin sebelum simpan.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              maxLength={250}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Pembeli tunai"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          {/* Total Preview */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Total Penjualan</span>
            <span className="text-lg font-extrabold text-red-600 font-mono tabular-nums">
              {formatRupiah(selectedProduct ? selectedProduct.hargaJual * qty : 0)}
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedProduct || isFutureDate}
            className={`w-full min-h-[50px] rounded-xl text-white text-sm font-bold transition-colors shadow-xs inline-flex items-center justify-center gap-2 disabled:bg-slate-300 disabled:cursor-not-allowed ${
              isBackdatedForm
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyimpan...
              </>
            ) : isBackdatedForm ? (
              `Simpan Penjualan Susulan (${formatDateShortId(saleDate)})`
            ) : (
              'Simpan Penjualan'
            )}
          </button>
        </form>
      </section>

      {/* Sales History & Report */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Riwayat &amp; Laporan Penjualan</h3>
              <p className="text-xs text-slate-500">
                Periode Tanggal Penjualan: <span className="font-semibold text-slate-700">{historyLabel}</span>
              </p>
            </div>
          </div>

          {/* Filter Tabs by Sale Date */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'today', label: 'Hari Ini' },
                { id: 'yesterday', label: 'Kemarin' },
                { id: 'range', label: 'Rentang' },
                { id: 'all', label: 'Semua' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHistoryFilter(opt.id)}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  historyFilter === opt.id
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Custom Date Range Picker */}
          {historyFilter === 'range' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dari Tanggal Penjualan
                </label>
                <input
                  type="date"
                  max={todayStr}
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sampai Tanggal Penjualan
                </label>
                <input
                  type="date"
                  max={todayStr}
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>
          )}

          {/* Summary KPI Strip following filtered saleDate */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
              <p className="text-[11px] font-semibold text-slate-500">Transaksi</p>
              <p className="text-sm sm:text-base font-extrabold text-slate-900 tabular-nums mt-0.5">
                {formatNumber(filteredSales.length)}
              </p>
            </div>
            <div className="rounded-xl bg-red-50/70 border border-red-100 px-3 py-2.5">
              <p className="text-[11px] font-semibold text-red-700">Total Omzet</p>
              <p className="text-sm sm:text-base font-extrabold text-red-600 tabular-nums mt-0.5 truncate">
                {formatRupiah(totalRevenue)}
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-2.5">
              <p className="text-[11px] font-semibold text-emerald-700">Total Laba</p>
              <p className="text-sm sm:text-base font-extrabold text-emerald-700 tabular-nums mt-0.5 truncate">
                {formatRupiah(totalProfit)}
              </p>
            </div>
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada riwayat penjualan pada periode tanggal penjualan ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredSales.map((sale) => {
              const saleDateDisplay = formatDateShortId(getSaleDateString(sale));
              const backdated = isBackdatedSale(sale);
              return (
                <div
                  key={sale.id}
                  className="px-4 py-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-bold text-slate-900 truncate">{sale.productName}</p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {sale.qty} pcs &times; {formatRupiah(sale.hargaJual)} ·{' '}
                      {sale.stockSource === 'display' ? 'Display' : 'Gudang'}
                    </p>
                    <p className="text-xs text-slate-500 inline-flex items-center gap-1 flex-wrap tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      <span className="font-semibold text-slate-700">
                        Tgl Jual: {saleDateDisplay}
                        {sale.saleTime ? `, ${sale.saleTime}` : ''}
                      </span>
                    </p>
                    {backdated && (
                      <div className="inline-flex items-center gap-1 rounded-md bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" />
                        <span>
                          Susulan, diinput {formatDateTime(sale.createdAt)} oleh{' '}
                          {sale.cashierName}
                        </span>
                      </div>
                    )}
                    {typeof sale.stockShortfall === 'number' && sale.stockShortfall > 0 && (
                      <p className="text-[11px] font-semibold text-amber-700">
                        Konfirmasi admin: selisih stok kurang {sale.stockShortfall} unit
                      </p>
                    )}
                    {sale.note && (
                      <p className="text-xs text-slate-400 truncate">
                        Catatan: {sale.note}
                      </p>
                    )}
                  </div>

                  <div className="flex items-start gap-2 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatRupiah(sale.total)}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-medium tabular-nums">
                        Laba {formatRupiah(sale.profit)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(sale)}
                      aria-label="Hapus riwayat penjualan"
                      className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Insufficient Stock Warning / Admin Confirmation Modal */}
      {shortStockModalOpen && selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isAdmin ? 'Stok Kurang — Konfirmasi Admin' : 'Stok Tidak Mencukupi'}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Stok {stockSource === 'display' ? 'Display' : 'Gudang'} untuk{' '}
                  <strong className="text-slate-900">{selectedProduct.name}</strong> saat ini{' '}
                  <strong>{availableStock}</strong> unit, sedangkan jumlah penjualan{' '}
                  <strong>{qty}</strong> unit (kurang <strong>{stockShortfall}</strong> unit).
                </p>
              </div>
            </div>

            {isAdmin ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed">
                Jika Anda lanjutkan sebagai admin, stok akan disesuaikan menjadi{' '}
                <strong>0</strong> dan selisih kurang <strong>{stockShortfall}</strong> unit
                akan dicatat di riwayat mutasi stok.
              </div>
            ) : (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 leading-relaxed">
                Hubungi admin KDKMP Glagaharum untuk mengonfirmasi transaksi penjualan saat stok
                sistem lebih kecil dari jumlah terjual.
              </div>
            )}

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShortStockModalOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                {isAdmin ? 'Batal' : 'Tutup'}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => executeSaveSale(true)}
                  className="flex-1 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    'Ya, Lanjutkan'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Sale Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hapus Catatan Penjualan?</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Catatan transaksi{' '}
                <span className="font-semibold text-slate-900">{confirmDelete.productName}</span>{' '}
                ({confirmDelete.qty} pcs) akan dihapus dari riwayat.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
