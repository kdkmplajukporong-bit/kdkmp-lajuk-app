import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Clock,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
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
  isReadOnly?: boolean;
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
  isReadOnly = false,
  onRecordSale,
  onDeleteSale,
  onOpenScanner,
  onNotify,
}) => {
  const todayStr = getLocalDateInput();
  const yesterdayStr = getYesterdayDateInput();

  // Tanggal & jam penjualan (mendukung backdate / penjualan susulan)
  const [saleDate, setSaleDate] = useState(todayStr);
  const [saleTime, setSaleTime] = useState(() => getCurrentTimeInput());

  // Pencarian & pemilihan barang (cara awal: cari/scan + dropdown pilih barang)
  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [qty, setQty] = useState('1');
  const [stockSource, setStockSource] = useState<StockSource>('display');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Konfirmasi admin saat stok tidak mencukupi
  const [stockConfirm, setStockConfirm] = useState<{
    product: Product;
    qty: number;
    stockSource: StockSource;
    available: number;
    note: string;
    saleDate: string;
    saleTime: string;
  } | null>(null);

  // Filter riwayat & laporan penjualan
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterMode>('today');
  const [rangeStart, setRangeStart] = useState(yesterdayStr);
  const [rangeEnd, setRangeEnd] = useState(todayStr);

  // Konfirmasi hapus riwayat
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

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name, 'id'));
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const qtyNum = Math.max(0, Math.round(Number(qty) || 0));
  const availableStock = selectedProduct
    ? stockSource === 'display'
      ? Number(selectedProduct.stokDisplay || 0)
      : Number(selectedProduct.stokGudang || 0)
    : 0;
  const isInsufficientStock = Boolean(
    selectedProduct && qtyNum > 0 && qtyNum > availableStock
  );

  const estimatedTotal = selectedProduct ? qtyNum * Number(selectedProduct.hargaJual || 0) : 0;
  const estimatedProfit = selectedProduct
    ? qtyNum * (Number(selectedProduct.hargaJual || 0) - Number(selectedProduct.hargaBeli || 0))
    : 0;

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
    const trimmed = code.trim().toLowerCase();
    const exact = products.find((p) => p.barcode.trim().toLowerCase() === trimmed);
    if (exact) {
      setSelectedProductId(exact.id);
      setSearch(exact.name);
      onNotify('success', `Barang dipilih: ${exact.name}`);
    } else {
      setSearch(code);
      onNotify('info', `Barcode "${code}" tidak cocok persis dengan barang yang ada.`);
    }
  };

  const executeSaveSale = async (
    product: Product,
    safeQty: number,
    source: StockSource,
    saleNote: string,
    targetDate: string,
    targetTime: string,
    allowInsufficientStock: boolean
  ) => {
    setSubmitting(true);
    try {
      await onRecordSale(product, safeQty, source, saleNote, {
        saleDate: targetDate,
        saleTime: targetTime,
        allowInsufficientStock,
      });

      const latestToday = getLocalDateInput();
      const dateText = formatDateShortId(targetDate);
      onNotify(
        'success',
        targetDate < latestToday
          ? `Penjualan susulan (${dateText}) tersimpan: ${product.name} × ${safeQty}`
          : `Penjualan tersimpan: ${product.name} × ${safeQty}`
      );
      setQty('1');
      setNote('');
      if (targetDate === latestToday) {
        setSaleTime(getCurrentTimeInput());
      }
      setStockConfirm(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menyimpan penjualan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const latestToday = getLocalDateInput();
    if (!saleDate || saleDate > latestToday) {
      onNotify('error', 'Tanggal penjualan tidak boleh memilih tanggal masa depan / besok.');
      return;
    }

    if (!selectedProduct) {
      onNotify('error', 'Pilih barang terlebih dahulu.');
      return;
    }

    if (qtyNum < 1) {
      onNotify('error', 'Jumlah penjualan minimal 1.');
      return;
    }

    const currentAvail =
      stockSource === 'display'
        ? Number(selectedProduct.stokDisplay || 0)
        : Number(selectedProduct.stokGudang || 0);

    if (qtyNum > currentAvail) {
      if (!isAdmin) {
        onNotify(
          'error',
          `Stok ${stockSource === 'display' ? 'Display' : 'Gudang'} tidak cukup (tersedia ${currentAvail}, dijual ${qtyNum}). Hubungi admin untuk konfirmasi.`
        );
        return;
      }
      setStockConfirm({
        product: selectedProduct,
        qty: qtyNum,
        stockSource,
        available: currentAvail,
        note,
        saleDate,
        saleTime,
      });
      return;
    }

    await executeSaveSale(
      selectedProduct,
      qtyNum,
      stockSource,
      note,
      saleDate,
      saleTime,
      false
    );
  };

  // === Riwayat & Laporan Penjualan ===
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

  return (
    <div className="space-y-4 pb-6">
      {/* === FORM PENCATATAN PENJUALAN (VERSI AWAL) === */}
      {isReadOnly ? (
        <section className="bg-amber-50 border border-amber-300 rounded-2xl p-4 sm:p-5 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-amber-950">
              Riwayat &amp; Laporan Penjualan (Mode Pratinjau)
            </h2>
            <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
              Pencatatan transaksi penjualan baru dan penghapusan riwayat dinonaktifkan untuk akun
              Peninjau. Anda tetap bisa melihat seluruh transaksi serta memakai filter tanggal di
              bawah ini.
            </p>
          </div>
        </section>
      ) : (
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Catat Penjualan</h2>
            <p className="text-xs text-slate-500">
              Pilih barang, jumlah, dan sumber stok — stok berkurang otomatis
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Tanggal Penjualan & Jam (mendukung Penjualan Susulan / backdate) */}
          <div
            className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
              isBackdatedForm
                ? 'bg-amber-50/80 border-amber-300'
                : 'bg-red-50/40 border-red-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="sale-date-input"
                className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
              >
                <Calendar
                  className={`w-4 h-4 ${isBackdatedForm ? 'text-amber-600' : 'text-red-600'}`}
                />
                Tanggal Penjualan
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSaleDate(todayStr)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold border transition-colors ${
                    saleDate === todayStr
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setSaleDate(yesterdayStr)}
                  className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold border transition-colors ${
                    saleDate === yesterdayStr
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Kemarin
                </button>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-2">
              <input
                id="sale-date-input"
                type="date"
                max={todayStr}
                value={saleDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className={`col-span-7 min-h-[46px] px-3 rounded-xl border bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 ${
                  isBackdatedForm
                    ? 'border-amber-400 focus:ring-amber-400'
                    : 'border-red-300 focus:ring-red-500'
                }`}
              />
              <div className="col-span-5 relative">
                <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="time"
                  value={saleTime}
                  onChange={(e) => setSaleTime(e.target.value)}
                  aria-label="Jam Penjualan"
                  className="w-full min-h-[46px] pl-8 pr-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            {isBackdatedForm && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg bg-amber-100 border border-amber-300 px-2.5 py-1.5 text-xs text-amber-950"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="font-extrabold">Penjualan Susulan</span>
                <span className="text-[11px] text-amber-800 truncate">
                  ({formatDateShortId(saleDate)})
                </span>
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
                className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-300 px-2.5 py-2 text-[11px] text-red-900 leading-snug"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Kas sudah ditutup</strong> oleh{' '}
                  <strong>{closedDateMatch.cashierName}</strong> ({closedDateMatch.shift}).{' '}
                  {isAdmin
                    ? 'Periksa atau batalkan tutup kas jika perlu.'
                    : 'Harap lapor ke admin.'}
                </span>
              </div>
            )}
          </div>

          {/* Cari / Scan Barcode + Dropdown Pilih Barang */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-slate-700">
              Pilih Barang *
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama barang atau barcode..."
                  className="w-full min-h-[44px] pl-9 pr-8 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenScanner(handleBarcodeMatch)}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
              >
                <Camera className="w-4 h-4 text-red-600" />
                Scan
              </button>
            </div>

            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              required
              className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              <option value="">
                {filteredProducts.length === 0
                  ? '-- Barang tidak ditemukan --'
                  : `-- Pilih Barang (${filteredProducts.length}) --`}
              </option>
              {filteredProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Display: {p.stokDisplay} | Gudang: {p.stokGudang}) —{' '}
                  {formatRupiah(p.hargaJual)}
                </option>
              ))}
            </select>

            {selectedProduct && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-slate-900 truncate">{selectedProduct.name}</p>
                  <p className="text-slate-500 font-mono">
                    {selectedProduct.barcode} · {selectedProduct.category}
                  </p>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <p className="font-extrabold text-red-600">
                    {formatRupiah(selectedProduct.hargaJual)}
                    {selectedProduct.unit ? ` / ${selectedProduct.unit}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Display: <strong>{selectedProduct.stokDisplay}</strong> · Gudang:{' '}
                    <strong>{selectedProduct.stokGudang}</strong>
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Sumber Stok & Jumlah (Qty) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-bold text-slate-700 mb-1.5">
                Ambil dari Stok
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setStockSource('display')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                    stockSource === 'display'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Display
                  {selectedProduct ? ` (${selectedProduct.stokDisplay})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setStockSource('gudang')}
                  className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                    stockSource === 'gudang'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gudang
                  {selectedProduct ? ` (${selectedProduct.stokGudang})` : ''}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="sale-qty-input"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                Jumlah (Qty) *
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQty(String(Math.max(1, qtyNum - 1)))}
                  aria-label="Kurangi jumlah"
                  className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="sale-qty-input"
                  type="number"
                  min={1}
                  max={1000000}
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 text-center text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  type="button"
                  onClick={() => setQty(String(qtyNum + 1))}
                  aria-label="Tambah jumlah"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white flex items-center justify-center"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {isInsufficientStock && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Stok {stockSource === 'display' ? 'Display' : 'Gudang'} saat ini hanya{' '}
                <strong>{availableStock}</strong>, sedangkan jumlah jual{' '}
                <strong>{qtyNum}</strong>.{' '}
                {isAdmin
                  ? 'Anda akan diminta konfirmasi sebelum menyimpan.'
                  : 'Hubungi admin untuk menyimpan transaksi ini.'}
              </span>
            </div>
          )}

          {/* Catatan (Opsional) */}
          <div>
            <label
              htmlFor="sale-note-input"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Catatan / Metode Bayar (Opsional)
            </label>
            <input
              id="sale-note-input"
              type="text"
              maxLength={250}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Tunai, QRIS, Transfer, Piutang, atau nama pembeli"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          {/* Ringkasan Total & Estimasi Laba */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-slate-500">Total Penjualan</p>
              <p className="text-lg font-extrabold text-red-600 font-mono tabular-nums">
                {formatRupiah(estimatedTotal)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold text-slate-500">Estimasi Laba</p>
              <p
                className={`text-sm font-bold font-mono tabular-nums ${
                  estimatedProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {formatRupiah(estimatedProfit)}
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedProduct || qtyNum < 1}
            className="w-full min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white text-sm font-bold shadow-xs transition-colors"
          >
            {submitting
              ? 'Menyimpan Penjualan...'
              : isBackdatedForm
              ? 'Simpan Penjualan Susulan'
              : 'Simpan Penjualan'}
          </button>
        </form>
      </section>
      )}

      {/* === RIWAYAT & LAPORAN PENJUALAN === */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Riwayat &amp; Laporan Penjualan</h3>
            <p className="text-xs text-slate-500">
              Periode Tanggal Penjualan:{' '}
              <span className="font-semibold text-slate-700">{historyLabel}</span>
            </p>
          </div>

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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>
          )}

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
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {sale.productName}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {sale.qty} pcs &times; {formatRupiah(sale.hargaJual)} ·{' '}
                      {sale.paymentMethod
                        ? sale.paymentMethod.toUpperCase()
                        : sale.stockSource === 'display'
                        ? 'Display'
                        : 'Gudang'}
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
                    {sale.note && (
                      <p className="text-xs text-slate-400 truncate">Catatan: {sale.note}</p>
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
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(sale)}
                        aria-label="Hapus riwayat penjualan"
                        className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Konfirmasi Admin jika stok kurang */}
      {stockConfirm && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Stok Tidak Mencukupi</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  Stok{' '}
                  <strong>
                    {stockConfirm.stockSource === 'display' ? 'Display' : 'Gudang'}
                  </strong>{' '}
                  untuk <strong>{stockConfirm.product.name}</strong> saat ini hanya{' '}
                  <strong>{stockConfirm.available}</strong>, sedangkan yang dijual{' '}
                  <strong>{stockConfirm.qty}</strong>. Tetap simpan transaksi ini (stok akan
                  menjadi 0)?
                </p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStockConfirm(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  executeSaveSale(
                    stockConfirm.product,
                    stockConfirm.qty,
                    stockConfirm.stockSource,
                    stockConfirm.note,
                    stockConfirm.saleDate,
                    stockConfirm.saleTime,
                    true
                  )
                }
                className="flex-1 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold"
              >
                {submitting ? 'Menyimpan...' : 'Tetap Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi Hapus Riwayat Penjualan */}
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
