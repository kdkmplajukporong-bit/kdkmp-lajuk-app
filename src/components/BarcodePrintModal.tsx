import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { CheckSquare, Printer, Square, X } from 'lucide-react';
import { formatRupiah } from '../lib/formatters';
import { Product } from '../types';

interface BarcodePrintModalProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
}

const BarcodeSvg: React.FC<{ value: string }> = ({ value }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        width: 1.7,
        height: 44,
        displayValue: true,
        fontSize: 11,
        fontOptions: 'bold',
        margin: 4,
        background: '#ffffff',
        lineColor: '#111827',
      });
    } catch {
      // Fallback if invalid chars
      try {
        JsBarcode(svgRef.current, value.replace(/[^\x20-\x7E]/g, '') || '000000', {
          format: 'CODE128',
          width: 1.7,
          height: 44,
          displayValue: true,
          fontSize: 11,
          margin: 4,
        });
      } catch {
        // Ignore
      }
    }
  }, [value]);

  return <svg ref={svgRef} className="max-w-full h-auto mx-auto" />;
};

export const BarcodePrintModal: React.FC<BarcodePrintModalProps> = ({
  open,
  products,
  onClose,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copies, setCopies] = useState<number>(2);
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (open) {
      setSelectedIds(products.slice(0, 6).map((p) => p.id));
    }
  }, [open, products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q)
    );
  }, [products, search]);

  if (!open) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllFiltered = () => {
    const ids = filtered.map((p) => p.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const selectedProducts = products.filter((p) => selectedIds.includes(p.id));
  const labels: Product[] = [];
  for (const prod of selectedProducts) {
    for (let i = 0; i < copies; i++) {
      labels.push(prod);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-3xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0 no-print">
          <div>
            <h3 className="text-base font-bold text-slate-900">Cetak Label Barcode</h3>
            <p className="text-xs text-slate-500">
              Pilih barang dan jumlah stiker untuk dicetak
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal cetak barcode"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari barang untuk dicetak..."
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                Jumlah/Barang:
              </label>
              <input
                type="number"
                min={1}
                max={24}
                value={copies}
                onChange={(e) =>
                  setCopies(Math.min(24, Math.max(1, parseInt(e.target.value || '1', 10))))
                }
                className="w-20 min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="w-4 h-4 accent-red-600"
              />
              Tampilkan Harga Jual
            </label>
          </div>

          {/* Selection list */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden no-print">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">
                Terpilih: {selectedProducts.length} barang ({labels.length} stiker)
              </span>
              <button
                type="button"
                onClick={selectAllFiltered}
                className="text-xs font-semibold text-red-600 hover:text-red-700 min-h-[32px] px-2"
              >
                Pilih / Batal Semua
              </button>
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  Tidak ada barang ditemukan.
                </p>
              ) : (
                filtered.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleId(item.id)}
                      className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-red-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                          <p className="text-xs font-mono text-slate-500 tabular-nums">
                            {item.barcode} · {formatRupiah(item.hargaJual)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Printable Preview Area */}
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2.5 no-print">
              Pratinjau Stiker Barcode
            </p>
            <div
              id="barcode-print-area"
              className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200"
            >
              {labels.length === 0 ? (
                <div className="col-span-full py-8 text-center text-xs text-slate-500">
                  Pilih minimal satu barang untuk menampilkan stiker barcode.
                </div>
              ) : (
                labels.map((item, idx) => (
                  <div
                    key={`${item.id}-${idx}`}
                    className="bg-white border border-slate-300 rounded-xl p-2.5 text-center break-inside-avoid"
                  >
                    <p className="text-[11px] font-bold text-slate-900 truncate">
                      KDKMP GLAGAHARUM
                    </p>
                    <p className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                      {item.name}
                    </p>
                    <div className="my-1">
                      <BarcodeSvg value={item.barcode} />
                    </div>
                    {showPrice && (
                      <p className="text-xs font-bold text-red-600 tabular-nums">
                        {formatRupiah(item.hargaJual)}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-200 bg-white flex items-center justify-end gap-3 shrink-0 no-print">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={labels.length === 0}
            onClick={() => window.print()}
            className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            Cetak ({labels.length})
          </button>
        </div>
      </div>
    </div>
  );
};
