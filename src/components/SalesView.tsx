import React, { useMemo, useState } from 'react';
import { Camera, Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { formatDateTime, formatNumber, formatRupiah, isTodayTimestamp } from '../lib/formatters';
import { Product, Sale, StockSource } from '../types';

interface SalesViewProps {
  products: Product[];
  sales: Sale[];
  onRecordSale: (
    product: Product,
    qty: number,
    stockSource: StockSource,
    note: string
  ) => Promise<void>;
  onDeleteSale: (sale: Sale) => Promise<void>;
  onOpenScanner: (onDetected: (code: string) => void) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  products,
  sales,
  onRecordSale,
  onDeleteSale,
  onOpenScanner,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [stockSource, setStockSource] = useState<StockSource>('display');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [historyFilter, setHistoryFilter] = useState<'today' | 'all'>('today');
  const [confirmDelete, setConfirmDelete] = useState<Sale | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  const filteredSales = useMemo(() => {
    if (historyFilter === 'today') {
      return sales.filter((s) => isTodayTimestamp(s.createdAt));
    }
    return sales;
  }, [sales, historyFilter]);

  const totalRevenue = useMemo(
    () => filteredSales.reduce((acc, s) => acc + s.total, 0),
    [filteredSales]
  );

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      onNotify('error', 'Pilih barang yang terjual terlebih dahulu.');
      return;
    }
    if (qty < 1 || qty > availableStock) {
      onNotify(
        'error',
        `Jumlah harus antara 1 sampai ${availableStock} (stok ${stockSource}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      await onRecordSale(selectedProduct, qty, stockSource, note);
      onNotify(
        'success',
        `Penjualan ${selectedProduct.name} (${qty} pcs) berhasil dicatat.`
      );
      setQty(1);
      setNote('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mencatat penjualan.');
    } finally {
      setSubmitting(false);
    }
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Record Sale Card */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Catat Penjualan</h2>
            <p className="text-xs text-slate-500">Otomatis memotong stok Display / Gudang</p>
          </div>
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

        <form onSubmit={handleSubmit} className="space-y-4">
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

          {/* Qty Stepper */}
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
                max={Math.max(1, availableStock)}
                value={qty}
                onChange={(e) => setQty(Math.max(1, parseInt(e.target.value || '1', 10)))}
                className="flex-1 min-h-[44px] text-center rounded-xl border border-slate-300 text-base font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(Math.max(1, availableStock), q + 1))}
                aria-label="Tambah jumlah"
                className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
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
            disabled={submitting || !selectedProduct || availableStock < 1}
            className="w-full min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white text-sm font-bold transition-colors shadow-xs"
          >
            {submitting
              ? 'Menyimpan...'
              : selectedProduct && availableStock < 1
              ? 'Stok Kosong'
              : 'Simpan Penjualan'}
          </button>
        </form>
      </section>

      {/* Sales History */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Riwayat Penjualan</h3>
            <p className="text-xs text-slate-500 tabular-nums">
              {formatNumber(filteredSales.length)} transaksi · Total{' '}
              <span className="font-bold text-red-600">{formatRupiah(totalRevenue)}</span>
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setHistoryFilter('today')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold ${
                historyFilter === 'today'
                  ? 'bg-white text-red-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setHistoryFilter('all')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold ${
                historyFilter === 'all'
                  ? 'bg-white text-red-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada riwayat penjualan pada periode ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredSales.map((sale) => (
              <div
                key={sale.id}
                className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">{sale.productName}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                    {sale.qty} pcs &times; {formatRupiah(sale.hargaJual)} ·{' '}
                    {sale.stockSource === 'display' ? 'Display' : 'Gudang'} ·{' '}
                    {formatDateTime(sale.createdAt)}
                  </p>
                  {sale.note && (
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      Catatan: {sale.note}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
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
            ))}
          </div>
        )}
      </section>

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
