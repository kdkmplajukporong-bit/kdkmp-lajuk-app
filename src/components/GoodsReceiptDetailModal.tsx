import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Package,
  Paperclip,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  formatDateId,
  formatFileSize,
  isImageMime,
  isPdfMime,
} from '../lib/attachmentUtils';
import { formatCartonItemHeadline } from '../lib/cartonUtils';
import { formatDateTime, formatNumber, formatRupiah } from '../lib/formatters';
import {
  cancelGoodsReceiptTransaction,
  fetchAttachmentDataUrl,
  fetchReceiptDetails,
} from '../services/goodsReceiptService';
import {
  ADMIN_EMAIL,
  GoodsReceipt,
  GoodsReceiptAttachment,
  GoodsReceiptItem,
} from '../types';

interface GoodsReceiptDetailModalProps {
  receipt: GoodsReceipt | null;
  user: User;
  isStoreAuthorized: boolean;
  isReadOnly?: boolean;
  canExport?: boolean;
  onClose: () => void;
  onCancelled: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const GoodsReceiptDetailModal: React.FC<GoodsReceiptDetailModalProps> = ({
  receipt,
  user,
  isStoreAuthorized,
  isReadOnly = false,
  canExport = true,
  onClose,
  onCancelled,
  onNotify,
}) => {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<GoodsReceiptItem[]>([]);
  const [attachments, setAttachments] = useState<GoodsReceiptAttachment[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [viewerAtt, setViewerAtt] = useState<GoodsReceiptAttachment | null>(null);
  const [viewerDataUrl, setViewerDataUrl] = useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const isAdmin = user.email === ADMIN_EMAIL && user.emailVerified;

  useEffect(() => {
    if (!receipt) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setItems([]);
    setAttachments([]);
    setViewerAtt(null);
    setViewerDataUrl(null);
    setConfirmCancelOpen(false);
    setCancelReason('');

    fetchReceiptDetails(user, isStoreAuthorized, receipt.id)
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setAttachments(res.attachments);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat detail penerimaan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [receipt, user, isStoreAuthorized]);

  if (!receipt) return null;

  const handleOpenAttachment = async (att: GoodsReceiptAttachment) => {
    setViewerAtt(att);
    setViewerDataUrl(null);
    setViewerLoading(true);
    try {
      const dataUrl = await fetchAttachmentDataUrl(
        user,
        isStoreAuthorized,
        receipt.id,
        att.id
      );
      setViewerDataUrl(dataUrl);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal memuat dokumen lampiran.'
      );
      setViewerAtt(null);
    } finally {
      setViewerLoading(false);
    }
  };

  const handleDownloadAttachment = (att: GoodsReceiptAttachment, dataUrl: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = att.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      await cancelGoodsReceiptTransaction(user, receipt, items, cancelReason);
      onNotify(
        'success',
        'Penerimaan dibatalkan. Stok gudang sudah dikurangi kembali.'
      );
      setConfirmCancelOpen(false);
      onCancelled();
      onClose();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membatalkan penerimaan.'
      );
    } finally {
      setCancelling(false);
    }
  };

  const isCancelled = receipt.status === 'cancelled';

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
          <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 sm:hidden" />

          {/* Header */}
          <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {receipt.receiptNumber}
                </h3>
                <span
                  className={`text-xs font-bold ${
                    isCancelled ? 'text-red-600' : 'text-emerald-700'
                  }`}
                >
                  · {isCancelled ? 'Dibatalkan' : 'Diterima'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {receipt.supplierName}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail penerimaan"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Metadata Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  Tanggal Terima
                </p>
                <p className="font-bold text-slate-900 mt-0.5">
                  {formatDateId(receipt.receiptDate)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 flex items-center gap-1">
                  <UserIcon className="w-3.5 h-3.5" />
                  Diinput Oleh
                </p>
                <p className="font-bold text-slate-900 mt-0.5 truncate">
                  {receipt.createdByName}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-slate-500">Total Nilai</p>
                <p className="font-extrabold text-red-600 font-mono tabular-nums mt-0.5">
                  {formatRupiah(receipt.totalAmount)}
                </p>
              </div>
              {receipt.note && (
                <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200">
                  <p className="text-slate-500">Catatan</p>
                  <p className="text-slate-800 mt-0.5 leading-relaxed">{receipt.note}</p>
                </div>
              )}
            </div>

            {/* Cancellation notice */}
            {isCancelled && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <Ban className="w-4 h-4 text-red-600 shrink-0" />
                  Penerimaan ini telah dibatalkan
                </p>
                <p>
                  Oleh: <span className="font-semibold">{receipt.cancelledByName || 'Admin'}</span>
                  {receipt.cancelledAt ? ` · ${formatDateTime(receipt.cancelledAt)}` : ''}
                </p>
                {receipt.cancelReason && (
                  <p>Alasan: {receipt.cancelReason}</p>
                )}
                <p className="text-red-700 pt-0.5">
                  Stok gudang telah dikurangi kembali sesuai qty penerimaan ini.
                </p>
              </div>
            )}

            {loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                Memuat detail barang &amp; dokumen...
              </div>
            ) : loadError ? (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {loadError}
              </div>
            ) : (
              <>
                {/* Line Items */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-red-600" />
                      Daftar Barang Diterima ({items.length})
                    </h4>
                    <span className="text-xs font-semibold text-slate-500 tabular-nums">
                      Total {formatNumber(receipt.totalQty)} unit
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                    {items.map((item) => {
                      const hasCarton =
                        Number(item.cartonCount || 0) > 0 && Number(item.pcsPerCarton || 0) > 0;
                      const unitLabel = item.unit || 'pcs';
                      const headline = formatCartonItemHeadline(
                        item.productName,
                        item.cartonCount,
                        item.pcsPerCarton,
                        item.loosePcs,
                        item.totalPcs ?? item.qty,
                        unitLabel
                      );
                      const perPcsPrice = item.hargaPerPcs ?? item.hargaBeli;
                      const perCartonPrice = Number(item.hargaPerKarton || 0);

                      return (
                        <div key={item.id} className="p-3.5 bg-white space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 leading-snug">
                                {headline}
                                {item.isNewProduct && (
                                  <span className="ml-1.5 text-[11px] font-semibold text-red-600">
                                    · Produk Baru
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                                {item.barcode} · {item.category}
                              </p>
                            </div>
                            <p className="text-sm font-bold text-slate-900 font-mono tabular-nums shrink-0">
                              {formatRupiah(item.subtotal)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1">
                            <div className="space-y-0.5 tabular-nums">
                              {hasCarton ? (
                                <p>
                                  <strong className="text-slate-900">
                                    {formatNumber(item.cartonCount || 0)} karton &times;{' '}
                                    {formatNumber(item.pcsPerCarton || 0)} {unitLabel}
                                    {Number(item.loosePcs || 0) > 0
                                      ? ` + ${formatNumber(item.loosePcs || 0)} lepas`
                                      : ''}{' '}
                                    = {formatNumber(item.totalPcs ?? item.qty)} {unitLabel}
                                  </strong>
                                </p>
                              ) : (
                                <p>
                                  Masuk:{' '}
                                  <strong className="text-slate-900">
                                    {formatNumber(item.qty)} {unitLabel}
                                  </strong>
                                </p>
                              )}
                              <p className="text-[11px] text-slate-500">
                                Harga:{' '}
                                <span className="font-semibold text-slate-700">
                                  {formatRupiah(perPcsPrice)} / {unitLabel}
                                </span>
                                {hasCarton && perCartonPrice > 0 && (
                                  <>
                                    {' '}
                                    ·{' '}
                                    <span className="font-semibold text-slate-700">
                                      {formatRupiah(perCartonPrice)} / karton
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>

                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 tabular-nums">
                              Stok: {formatNumber(item.stockBefore)}
                              <ArrowRight className="w-3 h-3 text-emerald-600" />
                              <strong className="text-emerald-700">
                                {formatNumber(item.stockAfter)}
                              </strong>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Attachments */}
                <section className="space-y-2.5">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Paperclip className="w-4 h-4 text-red-600" />
                    Dokumen Surat Terima ({attachments.length})
                  </h4>

                  {attachments.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 px-4 rounded-xl bg-slate-50 border border-slate-200">
                      Tidak ada foto atau PDF yang dilampirkan pada penerimaan ini.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {attachments.map((att) => {
                        const isPdf = isPdfMime(att.mimeType, att.name);
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => handleOpenAttachment(att)}
                            className="min-h-[56px] p-3 rounded-xl border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50/30 flex items-center gap-3 text-left transition-colors"
                          >
                            <div className="w-10 h-10 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                              {isPdf ? (
                                <FileText className="w-5 h-5" />
                              ) : (
                                <ImageIcon className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {att.name}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                {isPdf ? 'Dokumen PDF' : 'Foto'} · {formatFileSize(att.size)} · Ketuk untuk lihat
                              </p>
                            </div>
                            <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
            {isAdmin && !isReadOnly && !isCancelled && !loading && items.length > 0 ? (
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(true)}
                className="min-h-[44px] px-4 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <Ban className="w-4 h-4" />
                Batalkan Penerimaan
              </button>
            ) : (
              <div />
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>

      {/* Cancel Confirmation Modal (Admin only) */}
      {confirmCancelOpen && (
        <div className="fixed inset-0 z-[60] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">
                  Batalkan Penerimaan?
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Stok gudang untuk{' '}
                  <strong className="text-slate-900">{items.length} produk</strong>{' '}
                  dari surat <strong className="text-slate-900">{receipt.receiptNumber}</strong>{' '}
                  akan otomatis dikurangi kembali. Data tetap tersimpan dengan status Dibatalkan.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Alasan Pembatalan (Opsional)
              </label>
              <input
                type="text"
                maxLength={250}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Salah input jumlah barang"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setConfirmCancelOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-red-400 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
              >
                {cancelling ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  'Ya, Batalkan'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Document Viewer Modal */}
      {viewerAtt && (
        <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xs flex flex-col">
          <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
            <p className="text-sm font-semibold truncate">{viewerAtt.name}</p>
            <div className="flex items-center gap-2 shrink-0">
              {viewerDataUrl && canExport && (
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(viewerAtt, viewerDataUrl)}
                  className="min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Unduh
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setViewerAtt(null);
                  setViewerDataUrl(null);
                }}
                aria-label="Tutup tampilan dokumen"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-3 sm:p-6 flex items-center justify-center">
            {viewerLoading ? (
              <div className="text-white text-sm flex items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                Memuat dokumen...
              </div>
            ) : !viewerDataUrl ? (
              <p className="text-slate-300 text-sm">Dokumen gagal ditampilkan.</p>
            ) : isImageMime(viewerAtt.mimeType) ? (
              <img
                src={viewerDataUrl}
                alt={viewerAtt.name}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain rounded-xl bg-white"
              />
            ) : (
              <div className="w-full h-full max-w-4xl flex flex-col gap-3">
                <iframe
                  src={viewerDataUrl}
                  title={viewerAtt.name}
                  className="w-full flex-1 min-h-[65vh] bg-white rounded-xl"
                />
                <p className="text-center text-xs text-slate-300">
                  {canExport ? (
                    <>
                      Jika pratinjau PDF tidak muncul di browser HP, ketuk tombol{' '}
                      <strong>Unduh</strong> di kanan atas untuk membukanya.
                    </>
                  ) : (
                    'Mode Pratinjau — unduhan dokumen dinonaktifkan oleh admin.'
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
