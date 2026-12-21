import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  FileBarChart2,
  FileSpreadsheet,
  Package,
  Plus,
  ShoppingBag,
  TrendingUp,
  Warehouse,
} from 'lucide-react';
import {
  formatDateShortId,
  formatDateTime,
  formatNumber,
  formatRupiah,
  getLocalDateInput,
  getSaleDateString,
} from '../lib/formatters';
import { Product, Sale, TabId } from '../types';

interface DashboardViewProps {
  products: Product[];
  sales: Sale[];
  isAdmin?: boolean;
  isReadOnly?: boolean;
  onNavigate: (tab: TabId) => void;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  products,
  sales,
  isAdmin = false,
  isReadOnly = false,
  onNavigate,
  onAddProduct,
  onEditProduct,
}) => {
  const stats = useMemo(() => {
    let totalUnitGudang = 0;
    let totalUnitDisplay = 0;
    let totalNilaiStok = 0;
    const lowStockItems: Product[] = [];

    for (const p of products) {
      totalUnitGudang += p.stokGudang;
      totalUnitDisplay += p.stokDisplay;
      const totalStok = p.stokGudang + p.stokDisplay;
      totalNilaiStok += totalStok * p.hargaBeli;
      if (totalStok <= p.minStok) {
        lowStockItems.push(p);
      }
    }

    const todayStr = getLocalDateInput();
    const todaySales = sales.filter((s) => getSaleDateString(s) === todayStr);
    const penjualanHariIni = todaySales.reduce((acc, s) => acc + s.total, 0);

    lowStockItems.sort(
      (a, b) => a.stokGudang + a.stokDisplay - (b.stokGudang + b.stokDisplay)
    );

    return {
      totalBarang: products.length,
      totalUnit: totalUnitGudang + totalUnitDisplay,
      totalUnitGudang,
      totalUnitDisplay,
      stokMenipisCount: lowStockItems.length,
      lowStockItems,
      totalNilaiStok,
      penjualanHariIni,
      todaySalesCount: todaySales.length,
      todaySales,
    };
  }, [products, sales]);

  return (
    <div className="space-y-5">
      {/* Quick Hero Action Strip */}
      <div className="bg-red-600 rounded-2xl p-5 text-white shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-red-100">Ringkasan Toko &amp; Gudang</p>
          <h2 className="text-xl font-extrabold tracking-tight mt-0.5">
            KDKMP GLAGAHARUM
          </h2>
          <p className="text-xs text-red-100 mt-1 tabular-nums">
            Gudang {formatNumber(stats.totalUnitGudang)} unit · Display{' '}
            {formatNumber(stats.totalUnitDisplay)} unit
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {!isReadOnly && (
            <button
              type="button"
              onClick={onAddProduct}
              className="min-h-[44px] px-4 rounded-xl bg-white text-red-600 hover:bg-red-50 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Barang
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('penjualan')}
            className="min-h-[44px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white border border-red-500 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            {isReadOnly ? 'Lihat Penjualan' : 'Catat Jual'}
          </button>
        </div>
      </div>

      {/* Shortcut Menus: Rekap Penjualan Excel & Laporan Manager (Admin Only) */}
      <div className={`grid grid-cols-1 gap-3 ${isAdmin && !isReadOnly ? 'lg:grid-cols-2' : ''}`}>
        <button
          type="button"
          onClick={() => onNavigate('rekap_excel')}
          className="w-full bg-white border border-slate-200 hover:border-red-300 rounded-2xl p-4 flex items-center justify-between gap-3 text-left transition-colors shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900 truncate">
                Rekap Penjualan Excel
              </p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Download laporan bulanan 1 bulan (.xlsx asli, 3 sheet)
              </p>
            </div>
          </div>
          <span className="shrink-0 min-h-[36px] px-3 rounded-xl bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1">
            <span>Buka</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>

        {isAdmin && !isReadOnly && (
          <button
            type="button"
            onClick={() => onNavigate('laporan_manager')}
            className="w-full bg-white border border-red-200 hover:border-red-400 rounded-2xl p-4 flex items-center justify-between gap-3 text-left transition-colors shadow-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <FileBarChart2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 truncate">
                  Laporan Manager
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  Khusus Admin · 5 sheet lengkap tanpa modal &amp; laba
                </p>
              </div>
            </div>
            <span className="shrink-0 min-h-[36px] px-3 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1">
              <span>Buka</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        )}
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Total Barang */}
        <button
          type="button"
          onClick={() => onNavigate('barang')}
          className="bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-red-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Total Barang</span>
            <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatNumber(stats.totalBarang)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatNumber(stats.totalUnit)} total unit stok
          </p>
        </button>

        {/* Stok Menipis */}
        <button
          type="button"
          onClick={() => onNavigate('barang')}
          className="bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-red-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Stok Menipis</span>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                stats.stokMenipisCount > 0
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <p
            className={`text-2xl font-extrabold tabular-nums ${
              stats.stokMenipisCount > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatNumber(stats.stokMenipisCount)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {stats.stokMenipisCount > 0 ? 'Perlu segera restok' : 'Semua stok aman'}
          </p>
        </button>

        {/* Total Nilai Stok */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Total Nilai Stok</span>
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <Warehouse className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums truncate">
            {formatRupiah(stats.totalNilaiStok)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Berdasarkan harga beli</p>
        </div>

        {/* Penjualan Hari Ini */}
        <button
          type="button"
          onClick={() => onNavigate('penjualan')}
          className="bg-white border border-slate-200 rounded-2xl p-4 text-left hover:border-red-300 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Penjualan Hari Ini</span>
            <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-red-600 tabular-nums truncate">
            {formatRupiah(stats.penjualanHariIni)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatNumber(stats.todaySalesCount)} transaksi hari ini
          </p>
        </button>
      </div>

      {/* Two-Column Content: Stok Menipis & Penjualan Hari Ini */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Low Stock Alert List */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Boxes className="w-4 h-4 text-red-600" />
              <h3 className="text-sm font-bold text-slate-900">Barang Stok Menipis</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('barang')}
              className="text-xs font-semibold text-red-600 hover:text-red-700 inline-flex items-center gap-1 min-h-[36px]"
            >
              Lihat Barang
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.lowStockItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {products.length === 0
                ? 'Belum ada data barang. Tekan "Tambah Barang" untuk mulai mencatat stok.'
                : 'Semua stok barang berada di atas batas minimal.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.lowStockItems.slice(0, 6).map((item) => {
                const total = item.stokGudang + item.stokDisplay;
                return isReadOnly ? (
                  <div
                    key={item.id}
                    className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {item.category} · Gudang {item.stokGudang} · Display {item.stokDisplay}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-red-600 tabular-nums">
                        {total} pcs
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        Min {item.minStok}
                      </p>
                    </div>
                  </div>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onEditProduct(item)}
                    className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {item.category} · Gudang {item.stokGudang} · Display {item.stokDisplay}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-red-600 tabular-nums">
                        {total} pcs
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        Min {item.minStok}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Sales Today */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-red-600" />
              <h3 className="text-sm font-bold text-slate-900">Transaksi Hari Ini</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('penjualan')}
              className="text-xs font-semibold text-red-600 hover:text-red-700 inline-flex items-center gap-1 min-h-[36px]"
            >
              Semua Penjualan
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.todaySales.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Belum ada transaksi penjualan hari ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.todaySales.slice(0, 6).map((sale) => (
                <div
                  key={sale.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {sale.productName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                      {sale.qty} pcs · {sale.stockSource === 'display' ? 'Display' : 'Gudang'} ·{' '}
                      {sale.saleDate ? `${formatDateShortId(sale.saleDate)}${sale.saleTime ? ` ${sale.saleTime}` : ''}` : formatDateTime(sale.createdAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatRupiah(sale.total)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
