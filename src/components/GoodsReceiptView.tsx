import React, { useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  History,
  ImagePlus,
  Loader2,
  Paperclip,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateId,
  formatFileSize,
  getTodayDateInput,
  isImageMime,
  MAX_ATTACHMENTS,
  prepareAttachmentFile,
  PreparedAttachment,
} from '../lib/attachmentUtils';
import { formatNumber, formatRupiah } from '../lib/formatters';
import {
  createGoodsReceiptTransaction,
  ReceiptLineInput,
} from '../services/goodsReceiptService';
import {
  Category,
  GoodsReceipt,
  Product,
  UNIT_OPTIONS,
} from '../types';
import { GoodsReceiptDetailModal } from './GoodsReceiptDetailModal';

interface GoodsReceiptViewProps {
  user: User;
  isStoreAuthorized: boolean;
  products: Product[];
  categories: Category[];
  receipts: GoodsReceipt[];
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

interface DraftLine {
  localId: string;
  mode: 'existing' | 'new';
  productId: string;
  productSearch: string;
  newName: string;
  newCategory: string;
  newUnit: string;
  newHargaJual: string;
  unit: string;
  qty: string;
  hargaBeli: string;
}

function createEmptyLine(defaultCategory: string): DraftLine {
  return {
    localId: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    mode: 'existing',
    productId: '',
    productSearch: '',
    newName: '',
    newCategory: defaultCategory || 'Sembako',
    newUnit: 'pcs',
    newHargaJual: '',
    unit: 'pcs',
    qty: '1',
    hargaBeli: '',
  };
}

export const GoodsReceiptView: React.FC<GoodsReceiptViewProps> = ({
  user,
  isStoreAuthorized,
  products,
  categories,
  receipts,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'create' | 'history'>('create');
  const defaultCategory = categories[0]?.name || 'Sembako';

  // === Form State ===
  const [receiptDate, setReceiptDate] = useState<string>(getTodayDateInput());
  const [supplierName, setSupplierName] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [note, setNote] = useState('');
  const [attachments, setAttachments] = useState<PreparedAttachment[]>([]);
  const [preparingFile, setPreparingFile] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>(() => [
    createEmptyLine(defaultCategory),
  ]);

  const [pickerLineId, setPickerLineId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [duplicateWarningOpen, setDuplicateWarningOpen] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // === History Filter State ===
  const [historySearch, setHistorySearch] = useState('');
  const [historyDate, setHistoryDate] = useState('');
  const [selectedReceipt, setSelectedReceipt] = useState<GoodsReceipt | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  const categoryOptions = useMemo(() => {
    const names = categories.map((c) => c.name);
    if (!names.includes('Lain-lain')) names.push('Lain-lain');
    return Array.from(new Set(names));
  }, [categories]);

  const pickerProducts = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, pickerQuery]);

  const totalAmount = useMemo(() => {
    return lines.reduce((sum, line) => {
      const q = Math.max(0, Math.round(Number(line.qty) || 0));
      const h = Math.max(0, Number(line.hargaBeli) || 0);
      return sum + q * h;
    }, 0);
  }, [lines]);

  const filteredReceipts = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return receipts.filter((r) => {
      if (historyDate && r.receiptDate !== historyDate) return false;
      if (!q) return true;
      return (
        r.supplierName.toLowerCase().includes(q) ||
        r.receiptNumber.toLowerCase().includes(q) ||
        r.createdByName.toLowerCase().includes(q)
      );
    });
  }, [receipts, historySearch, historyDate]);

  // === Handlers ===
  const updateLine = (localId: string, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((l) => (l.localId === localId ? { ...l, ...patch } : l))
    );
  };

  const handleAddLine = () => {
    setLines((prev) => [...prev, createEmptyLine(defaultCategory)]);
  };

  const handleRemoveLine = (localId: string) => {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l.localId !== localId)));
  };

  const handlePickExistingProduct = (lineId: string, product: Product) => {
    updateLine(lineId, {
      mode: 'existing',
      productId: product.id,
      productSearch: product.name,
      unit: product.unit || 'pcs',
      hargaBeli: product.hargaBeli > 0 ? String(product.hargaBeli) : '',
    });
    setPickerLineId(null);
    setPickerQuery('');
  };

  const handleSwitchToNewProduct = (lineId: string) => {
    updateLine(lineId, {
      mode: 'new',
      productId: '',
      newName: pickerQuery.trim(),
      newCategory: defaultCategory,
      newUnit: 'pcs',
      unit: 'pcs',
    });
    setPickerLineId(null);
    setPickerQuery('');
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      onNotify('error', `Maksimal ${MAX_ATTACHMENTS} file surat terima.`);
      return;
    }

    const toProcess = fileList.slice(0, remaining);
    if (fileList.length > remaining) {
      onNotify('info', `Hanya ${remaining} file pertama yang ditambahkan (maks ${MAX_ATTACHMENTS} file).`);
    }

    setPreparingFile(true);
    try {
      const prepared: PreparedAttachment[] = [];
      for (const file of toProcess) {
        const result = await prepareAttachmentFile(file);
        prepared.push(result);
      }
      setAttachments((prev) => [...prev, ...prepared].slice(0, MAX_ATTACHMENTS));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gagal memproses file.');
    } finally {
      setPreparingFile(false);
    }
  };

  const handleRemoveAttachment = (localId: string) => {
    setAttachments((prev) => prev.filter((a) => a.localId !== localId));
  };

  const validateForm = (): ReceiptLineInput[] | null => {
    if (!receiptDate) {
      onNotify('error', 'Tanggal terima wajib diisi.');
      return null;
    }
    if (!supplierName.trim()) {
      onNotify('error', 'Nama supplier / pengirim wajib diisi.');
      return null;
    }
    if (!receiptNumber.trim()) {
      onNotify('error', 'Nomor surat jalan / nomor surat terima wajib diisi.');
      return null;
    }
    if (lines.length === 0) {
      onNotify('error', 'Tambahkan minimal 1 barang yang diterima.');
      return null;
    }

    const normalized: ReceiptLineInput[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const rowLabel = `Baris ${i + 1}`;
      const qty = Math.round(Number(line.qty) || 0);
      if (qty < 1) {
        onNotify('error', `${rowLabel}: Jumlah masuk harus minimal 1.`);
        return null;
      }
      const hargaBeli = Number(line.hargaBeli);
      if (line.hargaBeli === '' || !Number.isFinite(hargaBeli) || hargaBeli < 0) {
        onNotify('error', `${rowLabel}: Harga beli harus diisi dengan angka >= 0.`);
        return null;
      }

      if (line.mode === 'existing') {
        if (!line.productId || !productMap.has(line.productId)) {
          onNotify('error', `${rowLabel}: Pilih produk dari stok atau pilih "+ Produk Baru".`);
          return null;
        }
        normalized.push({
          mode: 'existing',
          productId: line.productId,
          unit: line.unit.trim() || productMap.get(line.productId)?.unit || 'pcs',
          qty,
          hargaBeli,
        });
      } else {
        if (!line.newName.trim()) {
          onNotify('error', `${rowLabel}: Nama produk baru wajib diisi.`);
          return null;
        }
        const hargaJual = Number(line.newHargaJual || '0');
        if (!Number.isFinite(hargaJual) || hargaJual < 0) {
          onNotify('error', `${rowLabel}: Harga jual produk baru tidak valid.`);
          return null;
        }
        normalized.push({
          mode: 'new',
          newName: line.newName.trim(),
          newCategory: line.newCategory || 'Lain-lain',
          newUnit: line.newUnit.trim() || 'pcs',
          newHargaJual: hargaJual,
          unit: line.newUnit.trim() || 'pcs',
          qty,
          hargaBeli,
        });
      }
    }

    return normalized;
  };

  const findDuplicateReceipt = (): boolean => {
    const s = supplierName.trim().toLowerCase();
    const n = receiptNumber.trim().toLowerCase();
    return receipts.some(
      (r) =>
        r.supplierName.trim().toLowerCase() === s &&
        r.receiptNumber.trim().toLowerCase() === n
    );
  };

  const executeSave = async (normalizedLines: ReceiptLineInput[]) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setDuplicateWarningOpen(false);

    try {
      const res = await createGoodsReceiptTransaction(user, {
        receiptDate,
        supplierName,
        receiptNumber,
        note,
        lines: normalizedLines,
        attachments,
      });

      if (res.attachmentFailed) {
        onNotify(
          'info',
          'Penerimaan tersimpan & stok bertambah, namun ada dokumen lampiran yang gagal diunggah.'
        );
      } else {
        onNotify('success', 'Penerimaan tersimpan, stok sudah ditambahkan');
      }

      // Reset form & switch to Riwayat tab
      setReceiptDate(getTodayDateInput());
      setSupplierName('');
      setReceiptNumber('');
      setNote('');
      setAttachments([]);
      setLines([createEmptyLine(defaultCategory)]);
      setSubTab('history');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan penerimaan barang.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    const normalized = validateForm();
    if (!normalized) return;

    if (findDuplicateReceipt()) {
      setDuplicateWarningOpen(true);
      return;
    }

    await executeSave(normalized);
  };

  const handleConfirmDuplicateSave = async () => {
    const normalized = validateForm();
    if (!normalized) {
      setDuplicateWarningOpen(false);
      return;
    }
    await executeSave(normalized);
  };

  return (
    <div className="space-y-4">
      {/* Page Title & Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
            Penerimaan Barang
          </h2>
          <p className="text-xs text-slate-500">
            Upload surat terima barang &amp; tambah stok gudang otomatis
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-xl sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('create')}
            className={`min-h-[42px] px-4 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              subTab === 'create'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            Buat Penerimaan
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`min-h-[42px] px-4 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              subTab === 'history'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <History className="w-4 h-4" />
            Riwayat ({receipts.length})
          </button>
        </div>
      </div>

      {/* === TAB 1: BUAT PENERIMAAN === */}
      {subTab === 'create' && (
        <form onSubmit={handleSubmitForm} className="space-y-4">
          {/* Header Info Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Informasi Surat Terima</h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tanggal Terima *
                </label>
                <input
                  type="date"
                  required
                  value={receiptDate}
                  onChange={(e) => setReceiptDate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Supplier / Pengirim *
                </label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Contoh: PT Sumber Makmur"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nomor Surat Jalan / Terima *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder="Contoh: SJ/2026/001"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>
          </section>

          {/* Upload Dokumen Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Dokumen Surat Terima
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Foto kamera/galeri atau PDF (maksimal {MAX_ATTACHMENTS} file, PDF maks 3 MB)
                </p>
              </div>
              <span className="text-xs font-bold text-slate-600 tabular-nums shrink-0">
                {attachments.length}/{MAX_ATTACHMENTS}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={preparingFile || attachments.length >= MAX_ATTACHMENTS}
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[46px] px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>Ambil Foto</span>
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFilesSelected}
                className="hidden"
              />

              <button
                type="button"
                disabled={preparingFile || attachments.length >= MAX_ATTACHMENTS}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[46px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ImagePlus className="w-4 h-4 text-red-600 shrink-0" />
                <span>Galeri / PDF</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                multiple
                onChange={handleFilesSelected}
                className="hidden"
              />
            </div>

            {preparingFile && (
              <div className="flex items-center gap-2 text-xs text-slate-600 py-1">
                <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                Memproses dan mengompres file...
              </div>
            )}

            {attachments.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                {attachments.map((att) => {
                  const isImg = isImageMime(att.mimeType);
                  return (
                    <div
                      key={att.localId}
                      className="relative rounded-xl border border-slate-200 bg-slate-50 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(att.localId)}
                        aria-label={`Hapus ${att.name}`}
                        className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-lg bg-slate-900/75 hover:bg-red-600 text-white flex items-center justify-center transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>

                      {isImg ? (
                        <img
                          src={att.dataUrl}
                          alt={att.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-28 object-cover bg-white"
                        />
                      ) : (
                        <div className="w-full h-28 flex flex-col items-center justify-center p-2 bg-red-50/50 text-red-600">
                          <FileText className="w-8 h-8 mb-1" />
                          <span className="text-[11px] font-bold">File PDF</span>
                        </div>
                      )}

                      <div className="p-2 bg-white border-t border-slate-200">
                        <p className="text-[11px] font-semibold text-slate-800 truncate">
                          {att.name}
                        </p>
                        <p className="text-[10px] text-slate-500 tabular-nums">
                          {formatFileSize(att.size)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Items List Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Daftar Barang Diterima
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Stok gudang akan bertambah otomatis &amp; harga beli diperbarui
                </p>
              </div>
              <span className="text-xs font-bold text-slate-600 tabular-nums">
                {lines.length} baris
              </span>
            </div>

            <div className="space-y-3.5">
              {lines.map((line, index) => {
                const selectedProduct = line.productId
                  ? productMap.get(line.productId) || null
                  : null;
                const qtyNum = Math.max(0, Math.round(Number(line.qty) || 0));
                const hargaNum = Math.max(0, Number(line.hargaBeli) || 0);
                const subtotal = qtyNum * hargaNum;
                const stockBefore = selectedProduct ? selectedProduct.stokGudang : 0;
                const stockAfter = stockBefore + qtyNum;

                return (
                  <div
                    key={line.localId}
                    className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        Barang #{index + 1}
                        {line.mode === 'new' && (
                          <span className="ml-1.5 text-red-600">· Produk Baru</span>
                        )}
                      </span>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.localId)}
                          className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      )}
                    </div>

                    {/* Product Picker or New Product Fields */}
                    {line.mode === 'existing' ? (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          Produk dari Stok *
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPickerLineId(line.localId);
                              setPickerQuery('');
                            }}
                            className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white hover:border-red-400 text-left flex items-center justify-between gap-2"
                          >
                            <span
                              className={`text-sm truncate ${
                                selectedProduct
                                  ? 'font-semibold text-slate-900'
                                  : 'text-slate-400'
                              }`}
                            >
                              {selectedProduct
                                ? selectedProduct.name
                                : 'Ketuk untuk cari & pilih produk...'}
                            </span>
                            <Search className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.localId, {
                                mode: 'new',
                                productId: '',
                                newName: '',
                                newCategory: defaultCategory,
                                newUnit: 'pcs',
                                unit: 'pcs',
                              })
                            }
                            className="min-h-[46px] px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold whitespace-nowrap shrink-0"
                          >
                            + Produk Baru
                          </button>
                        </div>
                        {selectedProduct && (
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Stok gudang saat ini:{' '}
                            <strong className="text-slate-800">
                              {formatNumber(stockBefore)} {line.unit}
                            </strong>{' '}
                            &rarr; menjadi{' '}
                            <strong className="text-emerald-700">
                              {formatNumber(stockAfter)} {line.unit}
                            </strong>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-white border border-red-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-red-700">
                            Data Produk Baru (otomatis dibuat di Stok Barang)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.localId, {
                                mode: 'existing',
                                newName: '',
                                newHargaJual: '',
                              })
                            }
                            className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                          >
                            Pilih stok ada
                          </button>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Nama Produk Baru *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={150}
                            value={line.newName}
                            onChange={(e) =>
                              updateLine(line.localId, { newName: e.target.value })
                            }
                            placeholder="Contoh: Minyak Goreng 1L"
                            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Kategori *
                            </label>
                            <select
                              value={line.newCategory}
                              onChange={(e) =>
                                updateLine(line.localId, {
                                  newCategory: e.target.value,
                                })
                              }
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
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Satuan *
                            </label>
                            <select
                              value={line.newUnit}
                              onChange={(e) =>
                                updateLine(line.localId, {
                                  newUnit: e.target.value,
                                  unit: e.target.value,
                                })
                              }
                              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                            >
                              {UNIT_OPTIONS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Harga Jual (Rp) *
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1000000000}
                              required
                              value={line.newHargaJual}
                              onChange={(e) =>
                                updateLine(line.localId, {
                                  newHargaJual: e.target.value,
                                })
                              }
                              placeholder="0"
                              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Qty, Satuan, Harga Beli, Subtotal */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jumlah Masuk *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10000000}
                          required
                          value={line.qty}
                          onChange={(e) =>
                            updateLine(line.localId, { qty: e.target.value })
                          }
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Satuan
                        </label>
                        <input
                          type="text"
                          value={line.mode === 'new' ? line.newUnit : line.unit}
                          onChange={(e) =>
                            line.mode === 'new'
                              ? updateLine(line.localId, {
                                  newUnit: e.target.value,
                                  unit: e.target.value,
                                })
                              : updateLine(line.localId, { unit: e.target.value })
                          }
                          list="kdkmp-unit-list"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Harga Beli / Satuan *
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1000000000}
                          required
                          value={line.hargaBeli}
                          onChange={(e) =>
                            updateLine(line.localId, { hargaBeli: e.target.value })
                          }
                          placeholder="0"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Subtotal
                        </label>
                        <div className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white flex items-center text-sm font-mono font-bold text-slate-900 tabular-nums truncate">
                          {formatRupiah(subtotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <datalist id="kdkmp-unit-list">
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>

            <button
              type="button"
              onClick={handleAddLine}
              className="w-full min-h-[46px] rounded-xl border-2 border-dashed border-red-300 bg-red-50/40 hover:bg-red-50 text-red-700 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Tambah Baris Barang
            </button>
          </section>

          {/* Note & Total Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Catatan (Opsional)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Barang lengkap, kemasan aman..."
                className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-600">
                  Total Nilai Penerimaan
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {lines.length} jenis barang · {attachments.length} dokumen
                </p>
              </div>
              <p className="text-xl font-extrabold text-red-600 font-mono tabular-nums">
                {formatRupiah(totalAmount)}
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || preparingFile}
              className="w-full min-h-[52px] rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Menyimpan &amp; Menambahkan Stok...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  Simpan &amp; Tambahkan ke Stok
                </>
              )}
            </button>
          </section>
        </form>
      )}

      {/* === TAB 2: RIWAYAT PENERIMAAN === */}
      {subTab === 'history' && (
        <div className="space-y-4">
          {/* Search & Date Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-8 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari supplier atau nomor surat jalan..."
                className="w-full min-h-[46px] pl-10 pr-9 rounded-xl bg-white border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              {historySearch && (
                <button
                  type="button"
                  onClick={() => setHistorySearch('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="sm:col-span-4 flex gap-2">
              <input
                type="date"
                value={historyDate}
                onChange={(e) => setHistoryDate(e.target.value)}
                className="flex-1 min-h-[46px] px-3 rounded-xl bg-white border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              {historyDate && (
                <button
                  type="button"
                  onClick={() => setHistoryDate('')}
                  className="min-h-[46px] px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-600"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {filteredReceipts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
              <p className="text-sm font-bold text-slate-800">
                {receipts.length === 0
                  ? 'Belum ada riwayat penerimaan barang'
                  : 'Tidak ada data yang cocok'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {receipts.length === 0
                  ? 'Gunakan tab "Buat Penerimaan" untuk mencatat barang masuk.'
                  : 'Coba ubah kata kunci pencarian atau reset filter tanggal.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredReceipts.map((r) => {
                const isCancelled = r.status === 'cancelled';
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setSelectedReceipt(r)}
                    className={`w-full text-left bg-white border rounded-2xl p-4 space-y-2.5 transition-colors ${
                      isCancelled
                        ? 'border-red-200 bg-red-50/20 hover:border-red-300'
                        : 'border-slate-200 hover:border-red-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate font-mono">
                          {r.receiptNumber}
                        </p>
                        <p className="text-xs font-semibold text-slate-700 truncate mt-0.5">
                          {r.supplierName}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 ${
                          isCancelled ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {isCancelled ? 'Dibatalkan' : 'Diterima'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                      <div className="text-slate-500 tabular-nums">
                        {formatDateId(r.receiptDate)} · {formatNumber(r.itemCount)} item (
                        {formatNumber(r.totalQty)} unit)
                      </div>
                      <p className="font-extrabold text-red-600 font-mono tabular-nums">
                        {formatRupiah(r.totalAmount)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="truncate">Oleh: {r.createdByName}</span>
                      {r.attachmentCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 shrink-0">
                          <Paperclip className="w-3 h-3 text-red-600" />
                          {r.attachmentCount} dokumen
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Searchable Product Picker Modal */}
      {pickerLineId && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[85vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Pilih Produk</h3>
              <button
                type="button"
                onClick={() => setPickerLineId(null)}
                aria-label="Tutup pilihan produk"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Ketik nama atau barcode produk..."
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <button
                type="button"
                onClick={() => handleSwitchToNewProduct(pickerLineId)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                + Produk Baru{pickerQuery.trim() ? `: "${pickerQuery.trim()}"` : ''}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {pickerProducts.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  Produk tidak ditemukan. Gunakan tombol <strong>+ Produk Baru</strong> di atas.
                </p>
              ) : (
                pickerProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePickExistingProduct(pickerLineId, p)}
                    className="w-full min-h-[58px] px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-red-50/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                      <p className="text-xs text-slate-500 font-mono truncate mt-0.5 tabular-nums">
                        {p.barcode} · {p.category}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-xs font-bold text-slate-800">
                        G: {formatNumber(p.stokGudang)} {p.unit || 'pcs'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatRupiah(p.hargaBeli)}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Receipt Warning Modal */}
      {duplicateWarningOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Nomor surat ini sudah pernah diinput
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Surat jalan <strong className="text-slate-900">{receiptNumber}</strong> dari{' '}
                  <strong className="text-slate-900">{supplierName}</strong> sudah tercatat di
                  riwayat. Yakin ingin tetap menyimpan sebagai penerimaan baru?
                </p>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setDuplicateWarningOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmDuplicateSave}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold"
              >
                Tetap Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      <GoodsReceiptDetailModal
        receipt={selectedReceipt}
        user={user}
        isStoreAuthorized={isStoreAuthorized}
        onClose={() => setSelectedReceipt(null)}
        onCancelled={() => setSelectedReceipt(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
