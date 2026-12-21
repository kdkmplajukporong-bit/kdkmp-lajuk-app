import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FileBarChart2,
  Landmark,
  Loader2,
  Package,
  PackageCheck,
  Receipt,
  ShieldCheck,
  TrendingUp,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { formatNumber, formatRupiah, getSaleDateString } from '../lib/formatters';
import {
  buildManagerMonthlyReport,
  downloadManagerReportExcel,
  ReceiptDetailBundle,
} from '../lib/managerReportExcel';
import { MONTH_NAMES_ID } from '../lib/monthlySalesExcel';
import { fetchReceiptDetails } from '../services/goodsReceiptService';
import { CashClosing, GoodsReceipt, Product, Sale } from '../types';

interface ManagerReportViewProps {
  user: User;
  isStoreAuthorized: boolean;
  sales: Sale[];
  products: Product[];
  receipts: GoodsReceipt[];
  cashClosings: CashClosing[];
  onBack: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const ManagerReportView: React.FC<ManagerReportViewProps> = ({
  user,
  isStoreAuthorized,
  sales,
  products,
  receipts,
  cashClosings,
  onBack,
  onNotify,
}) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [receiptBundles, setReceiptBundles] = useState<ReceiptDetailBundle[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([
      currentYear,
      currentYear - 1,
      currentYear - 2,
      currentYear - 3,
    ]);
    for (const s of sales) {
      const ds = getSaleDateString(s);
      if (/^\d{4}-\d{2}-\d{2}$/.test(ds)) years.add(Number(ds.slice(0, 4)));
    }
    for (const r of receipts) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.receiptDate || '')) {
        years.add(Number(r.receiptDate.slice(0, 4)));
      }
    }
    for (const c of cashClosings) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(c.closingDate || '')) {
        years.add(Number(c.closingDate.slice(0, 4)));
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [sales, receipts, cashClosings, currentYear]);

  // Fetch item-level details for active goods receipts in the selected month
  useEffect(() => {
    let cancelled = false;
    const prefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-`;
    const activeMonthReceipts = receipts.filter(
      (r) => r.status === 'active' && (r.receiptDate || '').startsWith(prefix)
    );

    if (activeMonthReceipts.length === 0) {
      setReceiptBundles([]);
      setLoadingReceipts(false);
      return;
    }

    setLoadingReceipts(true);
    Promise.all(
      activeMonthReceipts.map(async (receipt) => {
        try {
          const { items } = await fetchReceiptDetails(
            user,
            isStoreAuthorized,
            receipt.id
          );
          return { receipt, items };
        } catch {
          return { receipt, items: [] };
        }
      })
    )
      .then((bundles) => {
        if (!cancelled) {
          setReceiptBundles(bundles);
          setLoadingReceipts(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReceiptBundles(activeMonthReceipts.map((receipt) => ({ receipt, items: [] })));
          setLoadingReceipts(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedMonth, selectedYear, receipts, user, isStoreAuthorized]);

  const report = useMemo(
    () =>
      buildManagerMonthlyReport({
        month: selectedMonth,
        year: selectedYear,
        sales,
        products,
        receiptBundles,
        cashClosings,
      }),
    [selectedMonth, selectedYear, sales, products, receiptBundles, cashClosings]
  );

  const handleDownload = async () => {
    if (loadingReceipts) {
      onNotify('info', 'Sedang memuat rincian barang masuk, tunggu sebentar...');
      return;
    }
    setDownloading(true);
    try {
      await downloadManagerReportExcel(report);
      onNotify('success', `Berhasil mengunduh ${report.filename}`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat file Laporan Manager Excel.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[34px] text-xs font-semibold text-slate-600 hover:text-red-600 inline-flex items-center gap-1.5 mb-1"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Dashboard
        </button>
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
            <FileBarChart2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                Laporan Manager
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 border border-red-200 text-red-700 text-[10px] font-extrabold uppercase tracking-wide">
                <ShieldCheck className="w-3 h-3" />
                Khusus Admin
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Laporan lengkap bulanan 5 sheet (.xlsx) tanpa harga modal &amp; laba
            </p>
          </div>
        </div>
      </div>

      {/* Period Selector & Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="manager-month"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Pilih Bulan
            </label>
            <select
              id="manager-month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
            >
              {MONTH_NAMES_ID.map((name, idx) => (
                <option key={name} value={idx + 1}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="manager-year"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Pilih Tahun
            </label>
            <select
              id="manager-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 6 Required Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-700">
              <TrendingUp className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Total Omset</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-red-700 mt-1 tabular-nums truncate">
              {formatRupiah(report.totalOmset)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Receipt className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Jumlah Transaksi</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatNumber(report.transactionCount)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Package className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Total Item Terjual</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatNumber(report.totalItemSold)}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <PackageCheck className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Nilai Barang Masuk</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums truncate">
              {formatRupiah(report.incomingValue)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              {formatNumber(report.receiptCount)} surat terima
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Warehouse className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Nilai Sisa Stok</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums truncate">
              {formatRupiah(report.totalStockValue)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Berdasarkan harga jual
            </p>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
              <Wallet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Sisa Kas</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-emerald-800 mt-1 tabular-nums truncate">
              {formatRupiah(report.cashRemaining)}
            </p>
            <p className="text-[11px] text-emerald-700 mt-0.5 tabular-nums">
              Masuk {formatRupiah(report.cashInTotal)} · Keluar {formatRupiah(report.cashOutTotal)}
            </p>
          </div>
        </div>

        {/* Setoran ke Agrinas Summary */}
        <div
          className={`rounded-xl border p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs ${
            report.agrinasMissingProofDays > 0 || report.agrinasDiffTotal > 0
              ? 'bg-amber-50 border-amber-300'
              : 'bg-emerald-50/70 border-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2">
            <Landmark className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-[11px] font-semibold text-slate-600">Total Ditransfer ke Agrinas</p>
              <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                {formatRupiah(report.agrinasTransferredTotal)}
              </p>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-600">Selisih Belum Ditransfer</p>
            <p
              className={`text-sm font-extrabold tabular-nums ${
                report.agrinasDiffTotal === 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatRupiah(report.agrinasDiffTotal)}
            </p>
          </div>
          <div className="flex items-start gap-2">
            {report.agrinasMissingProofDays > 0 && (
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-[11px] font-semibold text-slate-600">Bukti Transfer Belum Ada</p>
              <p
                className={`text-sm font-extrabold tabular-nums ${
                  report.agrinasMissingProofDays === 0 ? 'text-emerald-700' : 'text-amber-900'
                }`}
              >
                {report.agrinasMissingProofDays === 0
                  ? '0 hari (Lengkap)'
                  : `${formatNumber(report.agrinasMissingProofDays)} hari`}
              </p>
            </div>
          </div>
        </div>

        {/* Filename & Download Button */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500">Nama file Excel:</p>
            <p className="text-xs font-mono font-semibold text-slate-800 break-all mt-0.5">
              {report.filename}
            </p>
            {loadingReceipts && (
              <p className="text-[11px] text-amber-700 inline-flex items-center gap-1 mt-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Memuat rincian item barang masuk...
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={downloading || loadingReceipts}
            onClick={handleDownload}
            className="min-h-[48px] px-5 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 disabled:text-slate-600 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors shrink-0 shadow-xs"
          >
            {downloading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyiapkan Excel...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Download Laporan Manager Excel</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Sheet Breakdown */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2 text-xs text-slate-600 leading-relaxed">
        <h3 className="text-sm font-bold text-slate-900">Isi File Excel (5 Sheet):</h3>
        <p>
          1. <strong>Ringkasan Manager</strong> — Kop logo KDKMP Glagaharum, ringkasan 14 baris
          (Total Omset, Total Ditransfer ke Agrinas, Selisih Belum Ditransfer, Hari Bukti Belum
          Ada, transaksi, barang masuk, nilai sisa stok harga jual, kas masuk/keluar/sisa kas),
          serta tempat tanda tangan <strong>Manager</strong> &amp; <strong>Ketua Pengurus</strong>.
        </p>
        <p>
          2. <strong>Rincian Produk Terjual</strong> — Diurutkan dari produk terlaris; total omset
          sama persis dengan Sheet 1. ({formatNumber(report.soldProductRows.length)} produk)
        </p>
        <p>
          3. <strong>Barang Masuk</strong> — Rincian seluruh penerimaan barang aktif di bulan{' '}
          {report.periodLabel}. ({formatNumber(report.goodsInRows.length)} baris item)
        </p>
        <p>
          4. <strong>Sisa Stok</strong> — Seluruh produk terdaftar dinilai dengan{' '}
          <strong>Harga Jual</strong> (Sisa Stok &times; Harga Jual). ({formatNumber(report.stockRows.length)} produk)
        </p>
        <p>
          5. <strong>Setoran ke Agrinas</strong> — Rekap transfer harian ke Agrinas (otomatis sama
          dengan omset &amp; selisih Rp 0 jika sesuai), kolom <strong>Bukti Transfer</strong> (Ada
          / Belum ada), dan baris berwarna <strong>kuning</strong> untuk hari beromset yang bukti
          transfernya belum diupload. ({formatNumber(report.agrinasRows.length)} tanggal)
        </p>
      </div>
    </div>
  );
};
