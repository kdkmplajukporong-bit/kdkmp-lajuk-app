import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Camera, ImagePlus, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { compressProductPhoto } from '../lib/attachmentUtils';
import { formatRupiah, generateEan13Barcode } from '../lib/formatters';
import { ProductInput } from '../services/storeService';
import { Category, Product } from '../types';

interface ProductFormModalProps {
  open: boolean;
  editingProduct: Product | null;
  categories: Category[];
  onClose: () => void;
  onSave: (data: ProductInput, productId?: string) => Promise<void>;
  onOpenScanner: (onScanned: (code: string) => void) => void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  open,
  editingProduct,
  categories,
  onClose,
  onSave,
  onOpenScanner,
}) => {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('Sembako');
  const [isiPerKarton, setIsiPerKarton] = useState('12');
  const [stokGudang, setStokGudang] = useState('0');
  const [stokDisplay, setStokDisplay] = useState('0');
  const [minStok, setMinStok] = useState('5');
  const [hargaBeli, setHargaBeli] = useState('0');
  const [hargaJual, setHargaJual] = useState('0');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoLoading, setPhotoLoading] = useState(false);
  const [moveQty, setMoveQty] = useState('1');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cameraPhotoRef = useRef<HTMLInputElement | null>(null);
  const galleryPhotoRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (editingProduct) {
      setName(editingProduct.name);
      setBarcode(editingProduct.barcode);
      setCategory(editingProduct.category);
      setIsiPerKarton(String(editingProduct.isiPerKarton));
      setStokGudang(String(editingProduct.stokGudang));
      setStokDisplay(String(editingProduct.stokDisplay));
      setMinStok(String(editingProduct.minStok));
      setHargaBeli(String(editingProduct.hargaBeli));
      setHargaJual(String(editingProduct.hargaJual));
      setPhotoDataUrl(editingProduct.photoDataUrl || '');
    } else {
      setName('');
      setBarcode('');
      setCategory(categories[0]?.name || 'Sembako');
      setIsiPerKarton('12');
      setStokGudang('0');
      setStokDisplay('0');
      setMinStok('5');
      setHargaBeli('');
      setHargaJual('');
      setPhotoDataUrl('');
    }
  }, [open, editingProduct, categories]);

  if (!open) return null;

  const categoryOptions = Array.from(
    new Set([
      ...categories.map((c) => c.name),
      ...(category ? [category] : []),
    ])
  );

  const handleMoveGudangToDisplay = () => {
    const qty = Math.max(1, parseInt(moveQty || '1', 10));
    const currentGudang = Math.max(0, parseInt(stokGudang || '0', 10));
    const currentDisplay = Math.max(0, parseInt(stokDisplay || '0', 10));
    if (qty > currentGudang) {
      setErrorMsg(`Stok Gudang hanya ${currentGudang}, tidak cukup dipindah ${qty}.`);
      return;
    }
    setErrorMsg(null);
    setStokGudang(String(currentGudang - qty));
    setStokDisplay(String(currentDisplay + qty));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Nama barang wajib diisi.');
      return;
    }
    if (!barcode.trim()) {
      setErrorMsg('Kode barcode wajib diisi.');
      return;
    }

    const payload: ProductInput = {
      name: name.trim().slice(0, 150),
      barcode: barcode.trim().slice(0, 64),
      category: category.trim().slice(0, 80) || 'Lain-lain',
      isiPerKarton: Math.max(1, parseInt(isiPerKarton || '1', 10)),
      stokGudang: Math.max(0, parseInt(stokGudang || '0', 10)),
      stokDisplay: Math.max(0, parseInt(stokDisplay || '0', 10)),
      minStok: Math.max(0, parseInt(minStok || '5', 10)),
      hargaBeli: Math.max(0, parseFloat(hargaBeli || '0')),
      hargaJual: Math.max(0, parseFloat(hargaJual || '0')),
      photoDataUrl,
    };

    setSaving(true);
    try {
      await onSave(payload, editingProduct?.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan barang.');
    } finally {
      setSaving(false);
    }
  };

  const beliNum = parseFloat(hargaBeli || '0') || 0;
  const jualNum = parseFloat(hargaJual || '0') || 0;
  const margin = jualNum - beliNum;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
        {/* Drag handle mobile */}
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden" />

        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {editingProduct ? 'Edit Data Barang' : 'Tambah Barang Baru'}
            </h3>
            <p className="text-xs text-slate-500">
              Lengkapi informasi stok gudang, display, dan harga
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form barang"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {/* Foto Produk (Kamera / Galeri) */}
          <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 bg-red-600 text-white flex items-center justify-center border border-slate-200">
              {photoDataUrl ? (
                <img
                  src={photoDataUrl}
                  alt={name || 'Foto produk'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-2xl font-extrabold tracking-tight">
                  {(name.trim() || 'K').slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  {photoDataUrl ? 'Ganti Foto Produk' : 'Foto Produk (Opsional)'}
                </p>
                <p className="text-[11px] text-slate-500">
                  {photoDataUrl
                    ? 'Ambil foto asli di rak kapan saja'
                    : 'Tersimpan di data barang'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={photoLoading}
                  onClick={() => cameraPhotoRef.current?.click()}
                  className="min-h-[36px] px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {photoDataUrl ? 'Ganti (Kamera)' : 'Kamera'}
                </button>
                <button
                  type="button"
                  disabled={photoLoading}
                  onClick={() => galleryPhotoRef.current?.click()}
                  className="min-h-[36px] px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-red-600" />
                  Galeri
                </button>
                {photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl('')}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                )}
              </div>
              {photoLoading && (
                <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin text-red-600" />
                  Mengompres foto...
                </p>
              )}
              <input
                ref={cameraPhotoRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setErrorMsg(null);
                  setPhotoLoading(true);
                  try {
                    const url = await compressProductPhoto(file);
                    setPhotoDataUrl(url);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto.');
                  } finally {
                    setPhotoLoading(false);
                  }
                }}
              />
              <input
                ref={galleryPhotoRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setErrorMsg(null);
                  setPhotoLoading(true);
                  try {
                    const url = await compressProductPhoto(file);
                    setPhotoDataUrl(url);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto.');
                  } finally {
                    setPhotoLoading(false);
                  }
                }}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Barang *
            </label>
            <input
              type="text"
              required
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Beras Ramos 5kg"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Kode Barcode *
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                maxLength={64}
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan atau ketik kode"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="button"
                onClick={() => onOpenScanner((code) => setBarcode(code))}
                title="Scan kamera"
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Camera className="w-4 h-4 text-red-600" />
                Scan
              </button>
              <button
                type="button"
                onClick={() => setBarcode(generateEan13Barcode())}
                title="Buat barcode otomatis"
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Sparkles className="w-4 h-4 text-red-600" />
                Auto
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Kategori *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Isi per Karton (Pcs)
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                required
                value={isiPerKarton}
                onChange={(e) => setIsiPerKarton(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Stok Gudang
              </label>
              <input
                type="number"
                min={0}
                max={10000000}
                required
                value={stokGudang}
                onChange={(e) => setStokGudang(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Stok Display
              </label>
              <input
                type="number"
                min={0}
                max={10000000}
                required
                value={stokDisplay}
                onChange={(e) => setStokDisplay(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Batas Menipis
              </label>
              <input
                type="number"
                min={0}
                max={1000000}
                required
                value={minStok}
                onChange={(e) => setMinStok(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>

          {editingProduct && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Pindah Gudang &rarr; Display</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  className="w-16 min-h-[38px] px-2 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums text-center"
                />
                <button
                  type="button"
                  onClick={handleMoveGudangToDisplay}
                  className="min-h-[38px] px-3 rounded-lg bg-white border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Pindah
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Harga Beli (Rp)
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                required
                value={hargaBeli}
                onChange={(e) => setHargaBeli(e.target.value)}
                placeholder="0"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Harga Jual (Rp)
              </label>
              <input
                type="number"
                min={0}
                max={1000000000}
                required
                value={hargaJual}
                onChange={(e) => setHargaJual(e.target.value)}
                placeholder="0"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-600">Estimasi Laba per Unit</span>
            <span
              className={`font-mono font-bold tabular-nums ${
                margin >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              {formatRupiah(margin)}
            </span>
          </div>

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[46px] rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-sm font-semibold shadow-xs"
            >
              {saving ? 'Menyimpan...' : editingProduct ? 'Simpan Perubahan' : 'Simpan Barang'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
