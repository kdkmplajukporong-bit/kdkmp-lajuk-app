import * as XLSX from 'xlsx';
import { Product } from '../types';

export interface ImportedProductRow {
  name: string;
  barcode: string;
  category: string;
  isiPerKarton: number;
  stokGudang: number;
  stokDisplay: number;
  minStok: number;
  hargaBeli: number;
  hargaJual: number;
}

export function exportStockOpnameExcel(products: Product[]): void {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  const sortedProducts = [...products].sort((a, b) =>
    a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
  );

  const sheetData: Array<Array<string | number | null>> = [
    ['STOK OPNAME - KDKMP Glagaharum'],
    [`Tanggal cetak: ${todayStr}`],
    ['Isi kolom "Stok Fisik" hasil hitung di rak/gudang; kolom "Selisih" terisi otomatis.'],
    [
      'No',
      'Barcode / Kode',
      'Nama Barang',
      'Kategori',
      'Satuan',
      'Stok Sistem (biji)',
      'Rincian (Gudang / Display)',
      'Stok Fisik',
      'Selisih',
      'Keterangan',
    ],
  ];

  sortedProducts.forEach((item, idx) => {
    const isiPerKarton = Math.max(1, item.isiPerKarton || 1);
    const stokGudang = item.stokGudang || 0;
    const stokDisplay = item.stokDisplay || 0;
    const stokSistemBiji = stokGudang * isiPerKarton + stokDisplay;
    const rincian =
      isiPerKarton === 1
        ? `Gudang: ${stokGudang} pcs | Display: ${stokDisplay} pcs`
        : `Gudang: ${stokGudang} karton | Display: ${stokDisplay} pcs`;

    sheetData.push([
      idx + 1,
      String(item.barcode ?? ''),
      item.name,
      item.category,
      'pcs',
      stokSistemBiji,
      rincian,
      null,
      null,
      null,
    ]);
  });

  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);

  // Merge A1:J1, A2:J2, A3:J3
  worksheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 9 } },
  ];

  // Ensure Barcode / Kode is stored strictly as text so leading zeros are preserved,
  // and set Excel formula =IF(H5="","",H5-F5) in column I starting row 5
  sortedProducts.forEach((item, idx) => {
    const rowIdx0 = 4 + idx; // 0-based row (row 5 = index 4)
    const excelRow = rowIdx0 + 1;

    const barcodeRef = XLSX.utils.encode_cell({ r: rowIdx0, c: 1 });
    worksheet[barcodeRef] = {
      t: 's',
      v: String(item.barcode ?? ''),
      z: '@',
    };

    const selisihRef = XLSX.utils.encode_cell({ r: rowIdx0, c: 8 });
    worksheet[selisihRef] = {
      t: 'n',
      f: `IF(H${excelRow}="","",H${excelRow}-F${excelRow})`,
    };
  });

  // Exact column widths: A=6, B=19, C=35, D=23, E=10, F=17, G=28, H=13, I=11, J=25
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 19 },
    { wch: 35 },
    { wch: 23 },
    { wch: 10 },
    { wch: 17 },
    { wch: 28 },
    { wch: 13 },
    { wch: 11 },
    { wch: 25 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'KDKMP Glagaharum');

  const filename = `stok-opname-kdkmp-glagaharum-${todayStr}.xlsx`;

  try {
    const wbOut = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 1000);
  } catch {
    XLSX.writeFile(workbook, filename);
  }
}

function normalizeHeader(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseIntSafe(val: unknown, fallback: number, min = 0, max = 10000000): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.min(max, Math.max(min, Math.round(val)));
  }
  const cleaned = String(val ?? '')
    .replace(/[^\d-]/g, '')
    .trim();
  const parsed = parseInt(cleaned, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseNumSafe(val: unknown, fallback: number, min = 0, max = 1000000000): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.min(max, Math.max(min, val));
  }
  const cleaned = String(val ?? '')
    .replace(/[^\d.-]/g, '')
    .trim();
  const parsed = parseFloat(cleaned);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export async function parseProductsFromExcel(file: File): Promise<ImportedProductRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel tidak memiliki sheet yang dapat dibaca.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const parsed: ImportedProductRow[] = [];

  for (const row of rawRows) {
    const mapped: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      mapped[normalizeHeader(k)] = v;
    }

    const name = String(
      mapped['namabarang'] ?? mapped['nama'] ?? mapped['name'] ?? mapped['produk'] ?? ''
    )
      .trim()
      .slice(0, 150);

    if (!name) continue;

    const rawBarcode = String(
      mapped['kodebarcode'] ?? mapped['barcode'] ?? mapped['kode'] ?? mapped['sku'] ?? ''
    )
      .trim()
      .slice(0, 64);

    const barcode =
      rawBarcode || `899${Date.now().toString().slice(-9)}${parsed.length}`.slice(0, 64);

    const category = String(mapped['kategori'] ?? mapped['category'] ?? 'Lain-lain')
      .trim()
      .slice(0, 80) || 'Lain-lain';

    const isiPerKarton = parseIntSafe(
      mapped['isiperkarton'] ?? mapped['karton'] ?? mapped['isi'] ?? 1,
      1,
      1,
      100000
    );
    const stokGudang = parseIntSafe(
      mapped['stokgudang'] ?? mapped['gudang'] ?? 0,
      0,
      0,
      10000000
    );
    const stokDisplay = parseIntSafe(
      mapped['stokdisplay'] ?? mapped['display'] ?? mapped['stoktoko'] ?? 0,
      0,
      0,
      10000000
    );
    const minStok = parseIntSafe(
      mapped['stokminimal'] ?? mapped['minstok'] ?? mapped['minimal'] ?? 5,
      5,
      0,
      1000000
    );
    const hargaBeli = parseNumSafe(
      mapped['hargabeli'] ?? mapped['beli'] ?? mapped['modal'] ?? 0,
      0,
      0,
      1000000000
    );
    const hargaJual = parseNumSafe(
      mapped['hargajual'] ?? mapped['jual'] ?? mapped['harga'] ?? 0,
      0,
      0,
      1000000000
    );

    parsed.push({
      name,
      barcode,
      category,
      isiPerKarton,
      stokGudang,
      stokDisplay,
      minStok,
      hargaBeli,
      hargaJual,
    });
  }

  return parsed;
}
