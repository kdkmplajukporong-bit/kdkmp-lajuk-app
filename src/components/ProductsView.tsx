import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Edit2,
  LayoutGrid,
  Plus,
  Printer,
  Search,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  exportStockOpnameExcel,
  ImportedProductRow,
  parseProductsFromExcel,
} from '../lib/excelUtils';
import { formatNumber, formatRupiah } from '../lib/formatters';
import { Category, Product } from '../types';

interface ProductsViewProps {
  products: Product[];
  categories: Category[];
  isReadOnly?: boolean;
  canExport?: boolean;
  onAddProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (product: Product) => Promise<void>;
  onImportExcel: (rows: ImportedProductRow[]) => Promise<{ created: number; updated: number }>;
  onOpenScanner: (onDetected: (code: string) => void) => void;
  onOpenBarcodePrint: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PINNED_CATEGORIES = [
  'Sembako',
  'Makanan & Minuman',
  'Rokok',
  'Kebutuhan Rumah',
  'Kesehatan & Perawatan',
  'Pertanian & Ternak',
  'Lain-lain',
];

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  categories,
  isReadOnly = false,
  canExport = true,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onImportExcel,
  onOpenScanner,
  onOpenBarcodePrint,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [viewMode, setViewMode] = useState<'auto' | 'table' | 'card'>('auto');
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ImportedProductRow[] | null>(null);
  const [importing, setImporting] = useState(false);

  const filterCategories = useMemo(() => {
    const extra = categories
      .map((c) => c.name)
      .filter((name) => !PINNED_CATEGORIES.includes(name));
    return ['Semua', ...PINNED_CATEGORIES, ...extra];
  }, [categories]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((item) => {
      const catMatch =
        selectedCategory === 'Semua' ||
        item.category.toLowerCase() === selectedCategory.toLowerCase();
      if (!catMatch) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCategory]);

  const stockSummary = useMemo(() => {
    let gudang = 0;
    let display = 0;
    for (const p of filteredProducts) {
      gudang += p.stokGudang;
      display += p.stokDisplay;
    }
    return { gudang, display };
  }, [filteredProducts]);

  const handleExportExcel = () => {
    exportStockOpnameExcel(products);
    onNotify('success', 'File stok opname Excel berhasil diunduh.');
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rows = await parseProductsFromExcel(file);
      if (rows.length === 0) {
        onNotify('error', 'Tidak ada baris barang valid ditemukan di file Excel.');
        return;
      }
      setImportPreview(rows);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca file Excel.'
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    setImporting(true);
    try {
      const res = await onImportExcel(importPreview);
      onNotify(
        'success',
        `Impor selesai: ${res.created} barang baru ditambahkan, ${res.updated} barang diperbarui.`
      );
      setImportPreview(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal mengimpor Excel.');
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteProduct(confirmDelete);
      onNotify('success', `Barang "${confirmDelete.name}" dihapus.`);
      setConfirmDelete(null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal menghapus barang.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action Bar: Tambah Barang + Excel & Barcode Tools */}
      {(!isReadOnly || canExport) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {!isReadOnly ? (
            <button
              type="button"
              onClick={onAddProduct}
              className="w-full sm:w-auto min-h-[48px] px-5 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-5 h-5" />
              Tambah Barang
            </button>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <button
                type="button"
                onClick={handleExportExcel}
                className="min-h-[44px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                title="Unduh stok opname Excel"
              >
                <Download className="w-4 h-4 text-red-600 shrink-0" />
                <span>Unduh stok opname Excel</span>
              </button>
            )}

            {!isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  title="Impor stok dari Excel"
                >
                  <Upload className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Impor Excel</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileSelected}
                  className="hidden"
                />
              </>
            )}

            {canExport && (
              <button
                type="button"
                onClick={onOpenBarcodePrint}
                className="min-h-[44px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                title="Cetak barcode"
              >
                <Printer className="w-4 h-4 text-red-600 shrink-0" />
                <span>Cetak Barcode</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search + Scan Barcode */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, kode, atau scan barcode..."
            className="w-full min-h-[46px] pl-10 pr-9 rounded-xl bg-white border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Hapus pencarian"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => onOpenScanner((code) => setSearch(code))}
          className="min-h-[46px] px-3.5 rounded-xl bg-white border border-slate-300 hover:border-red-400 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <Camera className="w-4 h-4 text-red-600" />
          <span>Scan</span>
        </button>
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {filterCategories.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors border ${
                active
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Info: Stok Gudang dan Stok Display + View Mode Toggle */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm">
          <div>
            <span className="text-slate-500">Stok Gudang: </span>
            <span className="font-bold text-slate-900 tabular-nums">
              {formatNumber(stockSummary.gudang)} unit
            </span>
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            |
          </span>
          <div>
            <span className="text-slate-500">Stok Display: </span>
            <span className="font-bold text-red-600 tabular-nums">
              {formatNumber(stockSummary.display)} unit
            </span>
          </div>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            |
          </span>
          <div className="text-slate-500 tabular-nums">
            {formatNumber(filteredProducts.length)} barang
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('card')}
            className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
              viewMode === 'card'
                ? 'bg-white text-red-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Kartu
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
              viewMode === 'table'
                ? 'bg-white text-red-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Tabel
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <p className="text-sm font-semibold text-slate-800">
            {products.length === 0
              ? 'Belum ada data barang tersimpan'
              : 'Barang tidak ditemukan'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {products.length === 0
              ? 'Klik tombol "Tambah Barang" atau "Impor Excel" untuk mengisi stok.'
              : 'Coba ubah kata kunci pencarian atau pilih kategori "Semua".'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card List (default on mobile when auto, or forced when card) */}
          <div
            className={
              viewMode === 'table'
                ? 'hidden'
                : viewMode === 'card'
                ? 'grid grid-cols-1 md:grid-cols-2 gap-3'
                : 'grid grid-cols-1 gap-3 md:hidden'
            }
          >
            {filteredProducts.map((item) => {
              const totalStok = item.stokGudang + item.stokDisplay;
              const isLow = totalStok <= item.minStok;
              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">
                        {item.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        {item.barcode} · {item.category}
                      </p>
                    </div>
                    {isLow && (
                      <span className="text-[11px] font-bold text-red-600 shrink-0">
                        Stok Menipis
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <p className="text-slate-500">Isi/Karton</p>
                      <p className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {formatNumber(item.isiPerKarton)} pcs
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Stok Gudang</p>
                      <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                        {formatNumber(item.stokGudang)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Stok Display</p>
                      <p className="font-bold text-red-600 tabular-nums mt-0.5">
                        {formatNumber(item.stokDisplay)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <p className="text-slate-500">Harga Beli</p>
                      <p className="font-semibold text-slate-800 tabular-nums mt-0.5">
                        {formatRupiah(item.hargaBeli)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Harga Jual</p>
                      <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                        {formatRupiah(item.hargaJual)}
                      </p>
                    </div>
                  </div>

                  {!isReadOnly && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onEditProduct(item)}
                        className="min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(item)}
                        className="min-h-[44px] rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Full Responsive Table (default on md+ when auto, or forced when table) */}
          <div
            className={
              viewMode === 'card'
                ? 'hidden'
                : viewMode === 'table'
                ? 'block'
                : 'hidden md:block'
            }
          >
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-3.5 whitespace-nowrap">Nama Barang</th>
                      <th className="py-3 px-3 whitespace-nowrap">Kode Barcode</th>
                      <th className="py-3 px-3 whitespace-nowrap">Kategori</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Isi/Karton</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Stok Gudang</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Stok Display</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Harga Beli</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Harga Jual</th>
                      {!isReadOnly && (
                        <th className="py-3 px-3.5 text-center whitespace-nowrap">Aksi</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredProducts.map((item) => {
                      const isLow = item.stokGudang + item.stokDisplay <= item.minStok;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-3.5 font-semibold text-slate-900">
                            <div>{item.name}</div>
                            {isLow && (
                              <span className="text-[11px] font-semibold text-red-600">
                                Stok menipis
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {item.barcode}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                            {item.category}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {formatNumber(item.isiPerKarton)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatNumber(item.stokGudang)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-red-600 tabular-nums whitespace-nowrap">
                            {formatNumber(item.stokDisplay)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                            {formatRupiah(item.hargaBeli)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatRupiah(item.hargaJual)}
                          </td>
                          {!isReadOnly && (
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onEditProduct(item)}
                                  title="Edit barang"
                                  className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDelete(item)}
                                  title="Hapus barang"
                                  className="min-h-[38px] px-2.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Hapus
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Hapus Barang?</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Barang <span className="font-semibold text-slate-900">{confirmDelete.name}</span>{' '}
                ({confirmDelete.barcode}) akan dihapus permanen dari database.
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

      {/* Excel Import Preview Modal */}
      {importPreview && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[85vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Konfirmasi Impor Excel</h3>
                <p className="text-xs text-slate-500">
                  Ditemukan {importPreview.length} baris barang siap disimpan ke Firestore
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 divide-y divide-slate-100">
              {importPreview.slice(0, 30).map((row, i) => (
                <div key={i} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{row.name}</p>
                    <p className="text-slate-500 font-mono truncate">
                      {row.barcode} · {row.category}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="font-semibold text-slate-800">
                      G:{row.stokGudang} / D:{row.stokDisplay}
                    </p>
                    <p className="text-red-600 font-semibold">{formatRupiah(row.hargaJual)}</p>
                  </div>
                </div>
              ))}
              {importPreview.length > 30 && (
                <p className="pt-3 text-center text-xs text-slate-500">
                  ...dan {importPreview.length - 30} baris lainnya.
                </p>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 flex gap-3">
              <button
                type="button"
                disabled={importing}
                onClick={() => setImportPreview(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={handleConfirmImport}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold"
              >
                {importing ? 'Mengimpor...' : `Impor ${importPreview.length} Barang`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
