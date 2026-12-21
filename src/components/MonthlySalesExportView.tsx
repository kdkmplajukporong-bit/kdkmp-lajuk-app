import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Download,
  FileSpreadsheet,
  Loader2,
  Package,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { formatNumber, formatRupiah, getSaleDateString } from '../lib/formatters';
import {
  buildMonthlySalesReport,
  downloadMonthlySalesExcel,
  MONTH_NAMES_ID,
} from '../lib/monthlySalesExcel';
import { Product, Sale } from '../types';

interface MonthlySalesExportViewProps {
  sales: Sale[];
  products: Product[];
  canExport?: boolean;
  onBack: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const MonthlySalesExportView: React.FC<MonthlySalesExportViewProps> = ({
  sales,
  products,
  canExport = true,
  onBack,
  onNotify,
}) => {
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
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
      if (/^\d{4}-\d{2}-\d{2}$/.test(ds)) {
        years.add(Number(ds.slice(0, 4)));
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [sales, currentYear]);

  const report = useMemo(
    () => buildMonthlySalesReport(sales, products, selectedMonth, selectedYear),
    [sales, products, selectedMonth, selectedYear]
  );

  const hasSales = report.transactionCount > 0;

  const handleDownload = async () => {
    if (!canExport) {
      onNotify('error', 'Akun Peninjau / Pratinjau tidak diizinkan mengunduh file Excel.');
      return;
    }
    if (!hasSales) {
      onNotify('info', 'Belum ada penjualan di bulan ini.');
      return;
    }
    setDownloading(true);
    try {
      await downloadMonthlySalesExcel(report);
      onNotify('success', `Berhasil mengunduh ${report.filename}`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat file Excel.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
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
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                Rekap Penjualan Excel
              </h2>
              <p className="text-xs text-slate-500">
                Download laporan penjualan 1 bulan format .xlsx asli (3 sheet)
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Period Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="rekap-month"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Pilih Bulan
            </label>
            <select
              id="rekap-month"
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
              htmlFor="rekap-year"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Pilih Tahun
            </label>
            <select
              id="rekap-year"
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

        {/* Summary KPI Cards before download */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Calendar className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Bulan Dipilih</span>
            </div>
            <p className="text-sm sm:text-base font-extrabold text-slate-900 mt-1">
              {report.periodLabel}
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
              <span>Item Terjual</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatNumber(report.totalQty)}
            </p>
          </div>

          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-red-700">
              <TrendingUp className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span>Total Omset</span>
            </div>
            <p className="text-sm sm:text-lg font-extrabold text-red-700 mt-1 tabular-nums truncate">
              {formatRupiah(report.totalOmset)}
            </p>
          </div>
        </div>

        {/* Empty state warning */}
        {!hasSales && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-bold text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Belum ada penjualan di bulan ini</span>
          </div>
        )}

        {/* Filename + Download Button */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500">Nama file Excel:</p>
            <p className="text-xs font-mono font-semibold text-slate-800 break-all mt-0.5">
              {report.filename}
            </p>
          </div>

          <button
            type="button"
            disabled={!hasSales || downloading || !canExport}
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
                <span>Download Excel</span>
              </>
            )}
          </button>
        </div>

        {!canExport && (
          <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            Mode Pratinjau — Anda dapat melihat ringkasan rekap, namun tombol unduh Excel dinonaktifkan.
          </p>
        )}
      </div>

      {/* Preview Tables when sales exist */}
      {hasSales && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Preview Sheet 1: Rekap Harian */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 bg-red-700 text-white flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-bold">Sheet 1 · Rekap Harian</h3>
              <span className="text-[11px] text-red-100">
                {formatNumber(report.dailyRows.length)} hari aktif
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-left font-bold">Tanggal</th>
                    <th className="px-3 py-2.5 text-center font-bold">Trx</th>
                    <th className="px-3 py-2.5 text-center font-bold">Item</th>
                    <th className="px-3 py-2.5 text-right font-bold">Omset</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.dailyRows.map((d) => (
                    <tr key={d.dateStr} className="hover:bg-slate-50">
                      <td className="px-3 py-2 text-slate-800 whitespace-nowrap">
                        {d.dateLabel}
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums text-slate-700">
                        {formatNumber(d.transactionCount)}
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums text-slate-700">
                        {formatNumber(d.totalQty)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatRupiah(d.totalOmset)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-red-50 border-t-2 border-red-600 text-red-900 font-extrabold">
                    <td className="px-3 py-2.5">TOTAL</td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      {formatNumber(report.transactionCount)}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      {formatNumber(report.totalQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {formatRupiah(report.totalOmset)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Preview Sheet 2: Rincian Produk */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 bg-red-700 text-white flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-bold">Sheet 2 · Rincian Produk</h3>
              <span className="text-[11px] text-red-100">
                {formatNumber(report.productRows.length)} produk
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 text-center font-bold">No</th>
                    <th className="px-3 py-2.5 text-left font-bold">Nama Produk</th>
                    <th className="px-3 py-2.5 text-center font-bold">Terjual</th>
                    <th className="px-3 py-2.5 text-right font-bold">Omset</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.productRows.map((p) => (
                    <tr key={p.productId} className="hover:bg-slate-50">
                      <td className="px-3 py-2 text-center tabular-nums text-slate-500">
                        {p.no}
                      </td>
                      <td className="px-3 py-2 text-slate-800">
                        <span className="font-semibold">{p.productName}</span>
                        <span className="text-[11px] text-slate-400 ml-1">({p.unit})</span>
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums font-semibold text-slate-700">
                        {formatNumber(p.totalQty)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatRupiah(p.totalOmset)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-red-50 border-t-2 border-red-600 text-red-900 font-extrabold">
                    <td colSpan={2} className="px-3 py-2.5">
                      TOTAL
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      {formatNumber(report.totalQty)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {formatRupiah(report.totalOmset)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Info about Sheet 3 */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 leading-relaxed">
        <p className="font-bold text-slate-800 mb-1">Isi lengkap file Excel (3 sheet):</p>
        <p>
          1. <strong>Rekap Harian</strong> (Tanggal, Jumlah Transaksi, Total Item Terjual, Total Omset) &middot;{' '}
          2. <strong>Rincian Produk</strong> (diurutkan dari yang paling laris) &middot;{' '}
          3. <strong>Detail Transaksi</strong> (Tanggal, Jam, Nama Produk, Satuan, Harga, Jumlah, Subtotal, Kasir / User).
          Judul kolom berwarna merah KDKMP, dibekukan (freeze), dan dilengkapi filter.
        </p>
      </div>
    </div>
  );
};
