import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  title = 'Scan Barcode Barang',
  onClose,
  onDetected,
}) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const elementId = 'kdkmp-barcode-reader';

  useEffect(() => {
    if (!open) return;
    let active = true;
    setErrorMsg(null);

    const startScanner = async () => {
      try {
        const scanner = new Html5Qrcode(elementId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 140 },
            aspectRatio: 1.4,
          },
          (decodedText) => {
            if (!active) return;
            active = false;
            onDetected(decodedText.trim());
            onClose();
          },
          () => {
            // Ignore frame scan misses
          }
        );
      } catch (err) {
        if (active) {
          setErrorMsg(
            err instanceof Error
              ? 'Kamera tidak tersedia atau izin ditolak. Anda tetap bisa mengetik kode barcode secara manual di bawah.'
              : 'Gagal membuka kamera.'
          );
        }
      }
    };

    const timer = window.setTimeout(startScanner, 120);

    return () => {
      active = false;
      window.clearTimeout(timer);
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (instance) {
        instance
          .stop()
          .then(() => instance.clear())
          .catch(() => {});
      }
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
    setManualCode('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{title}</h3>
              <p className="text-xs text-slate-500">Arahkan kamera ke garis barcode</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup scanner"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-2xl overflow-hidden bg-slate-900 min-h-[220px] flex items-center justify-center relative">
            <div id={elementId} className="w-full" />
            {errorMsg && (
              <p className="p-4 text-center text-xs text-slate-200 leading-relaxed">{errorMsg}</p>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Atau ketik kode barcode..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl whitespace-nowrap shrink-0"
            >
              Pakai Kode
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
