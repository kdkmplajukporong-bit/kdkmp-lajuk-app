import ExcelJS from 'exceljs';
import { getSaleDateString } from './formatters';
import { formatIndoFullDate, MONTH_NAMES_ID } from './monthlySalesExcel';
import { CashClosing, GoodsReceipt, GoodsReceiptItem, Product, Sale } from '../types';

export interface ManagerProductSoldRow {
  no: number;
  productName: string;
  unit: string;
  hargaJual: number;
  totalQty: number;
  totalOmset: number;
}

export interface ManagerGoodsInRow {
  dateStr: string;
  dateLabel: string;
  timeStr: string;
  productName: string;
  qty: number;
  unit: string;
  sender: string;
  supplier: string;
  receivedBy: string;
  condition: string;
}

export interface ManagerStockRow {
  no: number;
  productName: string;
  remainingStock: number;
  unit: string;
  hargaJual: number;
  stockValue: number;
  statusLabel: string;
}

export interface ManagerCashRow {
  dateStr: string;
  dateLabel: string;
  shift: string;
  cashierName: string;
  openingCash: number;
  cashIn: number; // tunai + qris + transfer (tanpa piutang/bon)
  cashOut: number; // totalExpense
  piutang: number;
  expectedCash: number;
  actualCash: number;
  difference: number;
  diffLabel: string;
}

export interface ManagerAgrinasRow {
  dateStr: string;
  dateLabel: string;
  omset: number;
  sudahDitransfer: number;
  selisih: number;
  transferDateTime: string;
  refNote: string;
  hasProof: boolean;
  buktiLabel: 'Ada' | 'Belum ada';
  needsWarning: boolean; // omset > 0 && !hasProof
}

export interface ManagerMonthlyReport {
  month: number; // 1..12
  year: number;
  monthName: string;
  periodLabel: string; // e.g. Desember 2026
  filename: string;
  // Summary metrics (NO harga modal / harga beli / laba!)
  totalOmset: number;
  transactionCount: number;
  totalItemSold: number;
  activeSalesDays: number;
  avgOmsetPerDay: number;
  receiptCount: number;
  incomingValue: number;
  totalIncomingQty: number;
  productTypeCount: number;
  totalRemainingUnits: number;
  totalStockValue: number; // sum of (sisaStok * hargaJual)
  cashInTotal: number;
  cashOutTotal: number;
  cashRemaining: number; // cashInTotal - cashOutTotal
  cashClosingCount: number;
  // Agrinas transfer summary
  agrinasTransferredTotal: number;
  agrinasDiffTotal: number;
  agrinasMissingProofDays: number;
  // Sheet datasets
  soldProductRows: ManagerProductSoldRow[];
  goodsInRows: ManagerGoodsInRow[];
  stockRows: ManagerStockRow[];
  cashRows: ManagerCashRow[];
  agrinasRows: ManagerAgrinasRow[];
}

export interface ReceiptDetailBundle {
  receipt: GoodsReceipt;
  items: GoodsReceiptItem[];
}

export function buildManagerReportFilename(month: number, year: number): string {
  const monthName = MONTH_NAMES_ID[Math.max(0, Math.min(11, month - 1))] || 'Bulan';
  return `Laporan-Manager-KDKMP-Glagaharum-${monthName}-${year}.xlsx`;
}

function getTimeFromTimestamp(ts?: { toDate: () => Date } | null): string {
  if (!ts) return '-';
  try {
    const dt = ts.toDate();
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '-';
  }
}

export function buildManagerMonthlyReport(params: {
  month: number;
  year: number;
  sales: Sale[];
  products: Product[];
  receiptBundles: ReceiptDetailBundle[];
  cashClosings: CashClosing[];
}): ManagerMonthlyReport {
  const { month, year, sales, products, receiptBundles, cashClosings } = params;
  const safeMonth = Math.max(1, Math.min(12, Math.floor(month)));
  const monthName = MONTH_NAMES_ID[safeMonth - 1];
  const periodLabel = `${monthName} ${year}`;
  const prefix = `${year}-${String(safeMonth).padStart(2, '0')}-`;

  const unitByProductId = new Map<string, string>();
  const unitByProductName = new Map<string, string>();
  for (const p of products) {
    const u = (p.unit || '').trim() || 'pcs';
    if (p.id) unitByProductId.set(p.id, u);
    if (p.name) unitByProductName.set(p.name.trim().toLowerCase(), u);
  }

  // ===== 1. SALES & SHEET 2 (Rincian Produk Terjual) =====
  let totalOmset = 0;
  let transactionCount = 0;
  let totalItemSold = 0;
  const salesDatesSet = new Set<string>();
  const omsetByDate = new Map<string, number>();

  const prodSoldMap = new Map<
    string,
    {
      productName: string;
      unit: string;
      totalQty: number;
      totalOmset: number;
      distinctPrices: Set<number>;
      lastPrice: number;
    }
  >();

  for (const sale of sales) {
    const dateStr = getSaleDateString(sale);
    if (!dateStr || !dateStr.startsWith(prefix)) continue;

    const qty = Number(sale.qty) || 0;
    const hargaJual = Number(sale.hargaJual) || 0;
    const rawTotal = Number(sale.total);
    const subtotal =
      Number.isFinite(rawTotal) && rawTotal >= 0 ? rawTotal : qty * hargaJual;
    const productName = (sale.productName || 'Produk').trim();
    const unit =
      (sale.productId && unitByProductId.get(sale.productId)) ||
      unitByProductName.get(productName.toLowerCase()) ||
      'pcs';

    transactionCount += 1;
    totalItemSold += qty;
    totalOmset += subtotal;
    salesDatesSet.add(dateStr);
    omsetByDate.set(dateStr, (omsetByDate.get(dateStr) ?? 0) + subtotal);

    const key = productName.toLowerCase();
    const existing = prodSoldMap.get(key);
    if (existing) {
      existing.totalQty += qty;
      existing.totalOmset += subtotal;
      existing.distinctPrices.add(hargaJual);
      existing.lastPrice = hargaJual;
    } else {
      prodSoldMap.set(key, {
        productName,
        unit,
        totalQty: qty,
        totalOmset: subtotal,
        distinctPrices: new Set([hargaJual]),
        lastPrice: hargaJual,
      });
    }
  }

  const soldProductRows: ManagerProductSoldRow[] = Array.from(prodSoldMap.values())
    .map((p) => ({
      no: 0,
      productName: p.productName,
      unit: p.unit,
      hargaJual:
        p.distinctPrices.size === 1
          ? p.lastPrice
          : p.totalQty > 0
          ? Math.round(p.totalOmset / p.totalQty)
          : p.lastPrice,
      totalQty: p.totalQty,
      totalOmset: p.totalOmset,
    }))
    .sort((a, b) => {
      if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
      if (b.totalOmset !== a.totalOmset) return b.totalOmset - a.totalOmset;
      return a.productName.localeCompare(b.productName, 'id');
    })
    .map((row, idx) => ({ ...row, no: idx + 1 }));

  const activeSalesDays = salesDatesSet.size;
  const avgOmsetPerDay =
    activeSalesDays > 0 ? Math.round(totalOmset / activeSalesDays) : 0;

  // ===== 2. GOODS RECEIPTS & SHEET 3 (Barang Masuk) =====
  const activeBundles = receiptBundles
    .filter(
      (b) =>
        b.receipt.status === 'active' &&
        (b.receipt.receiptDate || '').startsWith(prefix)
    )
    .sort((a, b) =>
      (a.receipt.receiptDate || '').localeCompare(b.receipt.receiptDate || '')
    );

  const receiptCount = activeBundles.length;
  let incomingValue = 0;
  let totalIncomingQty = 0;
  const goodsInRows: ManagerGoodsInRow[] = [];

  for (const { receipt, items } of activeBundles) {
    incomingValue += Number(receipt.totalAmount) || 0;
    const dateLabel = formatIndoFullDate(receipt.receiptDate);
    const timeStr = getTimeFromTimestamp(receipt.createdAt);
    const supplier = (receipt.supplierName || '-').trim();
    const sender = receipt.receiptNumber
      ? `${supplier} (${receipt.receiptNumber})`
      : supplier;
    const receivedBy = (receipt.createdByName || '-').trim();
    const condition = (receipt.note || '').trim() || 'Baik';

    if (items.length === 0) {
      const fallbackQty = Number(receipt.totalQty) || 0;
      totalIncomingQty += fallbackQty;
      goodsInRows.push({
        dateStr: receipt.receiptDate,
        dateLabel,
        timeStr,
        productName: receipt.itemsSummary || 'Barang diterima',
        qty: fallbackQty,
        unit: 'pcs',
        sender,
        supplier,
        receivedBy,
        condition,
      });
    } else {
      for (const item of items) {
        const qty = Number(item.totalPcs ?? item.qty) || 0;
        totalIncomingQty += qty;
        goodsInRows.push({
          dateStr: receipt.receiptDate,
          dateLabel,
          timeStr,
          productName: (item.productName || 'Produk').trim(),
          qty,
          unit: (item.unit || '').trim() || 'pcs',
          sender,
          supplier,
          receivedBy,
          condition,
        });
      }
    }
  }

  // ===== 3. REMAINING STOCK & SHEET 4 (Sisa Stok — Harga Jual ONLY!) =====
  const sortedProducts = [...products].sort((a, b) =>
    a.name.localeCompare(b.name, 'id')
  );
  let totalRemainingUnits = 0;
  let totalStockValue = 0;
  const stockRows: ManagerStockRow[] = sortedProducts.map((p, idx) => {
    const remainingStock = (Number(p.stokGudang) || 0) + (Number(p.stokDisplay) || 0);
    const hargaJual = Number(p.hargaJual) || 0;
    const stockValue = remainingStock * hargaJual;
    const minStok = Number(p.minStok) || 0;
    const statusLabel =
      remainingStock <= 0
        ? 'Habis'
        : remainingStock <= minStok
        ? 'Stok Menipis'
        : 'Aman';

    totalRemainingUnits += remainingStock;
    totalStockValue += stockValue;

    return {
      no: idx + 1,
      productName: (p.name || 'Produk').trim(),
      remainingStock,
      unit: (p.unit || '').trim() || 'pcs',
      hargaJual,
      stockValue,
      statusLabel,
    };
  });

  // ===== 4. CASH CLOSINGS & SHEET 5 (Rekap Kas) =====
  const monthClosings = cashClosings
    .filter(
      (c) => c.status === 'active' && (c.closingDate || '').startsWith(prefix)
    )
    .sort((a, b) => (a.closingDate || '').localeCompare(b.closingDate || ''));

  let cashInTotal = 0;
  let cashOutTotal = 0;
  const cashRows: ManagerCashRow[] = monthClosings.map((c) => {
    const cashIn =
      (Number(c.totalTunai) || 0) +
      (Number(c.totalQris) || 0) +
      (Number(c.totalTransfer) || 0);
    const cashOut = Number(c.totalExpense) || 0;
    const piutang = Number(c.totalPiutang) || 0;
    cashInTotal += cashIn;
    cashOutTotal += cashOut;

    const diffLabel =
      c.diffStatus === 'pas'
        ? 'Pas'
        : c.diffStatus === 'kurang'
        ? 'Kurang'
        : 'Lebih';

    return {
      dateStr: c.closingDate,
      dateLabel: formatIndoFullDate(c.closingDate),
      shift: c.shift || '-',
      cashierName: (c.guardName || c.cashierName || '-').trim(),
      openingCash: Number(c.openingCash) || 0,
      cashIn,
      cashOut,
      piutang,
      expectedCash: Number(c.expectedCash) || 0,
      actualCash: Number(c.actualCash) || 0,
      difference: Number(c.difference) || 0,
      diffLabel,
    };
  });

  const cashRemaining = cashInTotal - cashOutTotal;

  // ===== 5. SETORAN KE AGRINAS (SHEET 5) =====
  const closingsByDate = new Map<string, CashClosing[]>();
  for (const c of monthClosings) {
    const arr = closingsByDate.get(c.closingDate) ?? [];
    arr.push(c);
    closingsByDate.set(c.closingDate, arr);
  }

  const allAgrinasDates = Array.from(
    new Set<string>([...omsetByDate.keys(), ...closingsByDate.keys()])
  ).sort((a, b) => a.localeCompare(b));

  let agrinasTransferredTotal = 0;
  let agrinasDiffTotal = 0;
  let agrinasMissingProofDays = 0;

  const agrinasRows: ManagerAgrinasRow[] = allAgrinasDates.map((dateStr) => {
    const omset = omsetByDate.get(dateStr) ?? 0;
    const dayClosings = closingsByDate.get(dateStr) ?? [];

    const hasExplicitTransfer = dayClosings.some(
      (c) => typeof c.agrinasAmount === 'number' && Number.isFinite(c.agrinasAmount)
    );
    // Default rule: omset is transferred to Agrinas on the same day => Sudah Ditransfer = omset, Selisih = 0
    const sudahDitransfer = hasExplicitTransfer
      ? dayClosings.reduce(
          (sum, c) =>
            sum +
            (typeof c.agrinasAmount === 'number' && Number.isFinite(c.agrinasAmount)
              ? Math.max(0, c.agrinasAmount)
              : Math.max(0, Number(c.totalOmzet) || 0)),
          0
        )
      : omset;

    const selisih = omset - sudahDitransfer;
    const hasProof = dayClosings.some((c) => (Number(c.agrinasProofCount) || 0) > 0);
    const buktiLabel: 'Ada' | 'Belum ada' = hasProof ? 'Ada' : 'Belum ada';
    const needsWarning = omset > 0 && !hasProof;

    if (needsWarning) {
      agrinasMissingProofDays += 1;
    }
    agrinasTransferredTotal += sudahDitransfer;
    agrinasDiffTotal += selisih;

    const transferLabels = dayClosings
      .filter((c) => c.agrinasTransferDate)
      .map((c) => {
        const dLabel = formatIndoFullDate(c.agrinasTransferDate!);
        return c.agrinasTransferTime ? `${dLabel} ${c.agrinasTransferTime}` : dLabel;
      });
    const transferDateTime =
      transferLabels.length > 0
        ? Array.from(new Set(transferLabels)).join(', ')
        : omset > 0
        ? `${formatIndoFullDate(dateStr)} (hari yang sama)`
        : '-';

    const refNotes = Array.from(
      new Set(
        dayClosings
          .map((c) => (c.agrinasRefNote || '').trim())
          .filter((s) => s.length > 0)
      )
    );
    const refNote = refNotes.length > 0 ? refNotes.join(' | ') : '-';

    return {
      dateStr,
      dateLabel: formatIndoFullDate(dateStr),
      omset,
      sudahDitransfer,
      selisih,
      transferDateTime,
      refNote,
      hasProof,
      buktiLabel,
      needsWarning,
    };
  });

  return {
    month: safeMonth,
    year,
    monthName,
    periodLabel,
    filename: buildManagerReportFilename(safeMonth, year),
    totalOmset,
    transactionCount,
    totalItemSold,
    activeSalesDays,
    avgOmsetPerDay,
    receiptCount,
    incomingValue,
    totalIncomingQty,
    productTypeCount: products.length,
    totalRemainingUnits,
    totalStockValue,
    cashInTotal,
    cashOutTotal,
    cashRemaining,
    cashClosingCount: monthClosings.length,
    agrinasTransferredTotal,
    agrinasDiffTotal,
    agrinasMissingProofDays,
    soldProductRows,
    goodsInRows,
    stockRows,
    cashRows,
    agrinasRows,
  };
}

const KDKMP_RED = 'FFB91C1C';
const KDKMP_RED_SOFT = 'FFFEE2E2';
const KDKMP_RED_DARK = 'FF7F1D1D';
const BORDER_SLATE = 'FFE2E8F0';
const BORDER_HEADER = 'FF991B1B';
const ZEBRA_BG = 'FFF8FAFC';
const TEXT_DARK = 'FF0F172A';
const TEXT_MUTED = 'FF475569';
const RUPIAH_FMT = '"Rp "#,##0';
const INT_FMT = '#,##0';

const thinBorder = (argb: string): Partial<ExcelJS.Borders> => ({
  top: { style: 'thin', color: { argb } },
  left: { style: 'thin', color: { argb } },
  bottom: { style: 'thin', color: { argb } },
  right: { style: 'thin', color: { argb } },
});

const totalBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: KDKMP_RED } },
  left: { style: 'thin', color: { argb: 'FFFECACA' } },
  bottom: { style: 'double', color: { argb: KDKMP_RED } },
  right: { style: 'thin', color: { argb: 'FFFECACA' } },
};

function styleHeaderRow(row: ExcelJS.Row, headers: string[]): void {
  row.values = headers;
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder(BORDER_HEADER);
  });
}

function styleSubSheetTitle(
  sheet: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  subtitle: string
): void {
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const t = sheet.getCell('A1');
  t.value = title;
  t.font = { name: 'Calibri', size: 14, bold: true, color: { argb: KDKMP_RED } };
  t.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(`A2:${lastColLetter}2`);
  const s = sheet.getCell('A2');
  s.value = subtitle;
  s.font = { name: 'Calibri', size: 11, bold: true, color: { argb: TEXT_MUTED } };
  s.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 19;
  sheet.getRow(3).height = 8;
}

function autoFitColumns(
  sheet: ExcelJS.Worksheet,
  colCount: number,
  currencyCols: number[],
  minWidths: Record<number, number> = {},
  skipRows = 2
): void {
  const currencySet = new Set(currencyCols);
  for (let colIdx = 1; colIdx <= colCount; colIdx++) {
    let maxLen = minWidths[colIdx] ?? 10;
    const col = sheet.getColumn(colIdx);
    col.eachCell({ includeEmpty: false }, (cell, rowNum) => {
      if (rowNum <= skipRows) return;
      const val = cell.value;
      if (val === null || val === undefined) return;
      let len = 0;
      if (typeof val === 'number') {
        const fmt = val.toLocaleString('id-ID');
        len = currencySet.has(colIdx) ? fmt.length + 4 : fmt.length;
      } else {
        len = String(val).length;
      }
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(Math.max(maxLen + 4, minWidths[colIdx] ?? 11), 52);
  }
}

export async function buildManagerReportWorkbook(
  report: ManagerMonthlyReport,
  logoPngBuffer?: ArrayBuffer | null
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KDKMP GLAGAHARUM';
  workbook.created = new Date();

  // ================= SHEET 1: RINGKASAN MANAGER =================
  const wsSummary = workbook.addWorksheet('Ringkasan Manager');
  wsSummary.columns = [
    { width: 6 },
    { width: 38 },
    { width: 24 },
    { width: 24 },
  ];

  // Kop Surat
  wsSummary.getRow(1).height = 24;
  wsSummary.getRow(2).height = 24;
  wsSummary.getRow(3).height = 20;
  wsSummary.getRow(4).height = 10;

  if (logoPngBuffer && logoPngBuffer.byteLength > 0) {
    try {
      const imageId = workbook.addImage({
        buffer: logoPngBuffer,
        extension: 'png',
      });
      wsSummary.addImage(imageId, {
        tl: { col: 0.15, row: 0.15 },
        ext: { width: 64, height: 64 },
      });
    } catch {
      // Skip logo embedding gracefully if image fails
    }
  }

  wsSummary.mergeCells('B1:D1');
  const orgCell = wsSummary.getCell('B1');
  orgCell.value = 'KOPERASI DESA MERAH PUTIH GLAGAHARUM';
  orgCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: KDKMP_RED } };
  orgCell.alignment = { vertical: 'bottom', horizontal: 'left' };

  wsSummary.mergeCells('B2:D2');
  const repTitle = wsSummary.getCell('B2');
  repTitle.value = `Laporan Manager Bulan ${report.monthName} Tahun ${report.year}`;
  repTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: TEXT_DARK } };
  repTitle.alignment = { vertical: 'middle', horizontal: 'left' };

  wsSummary.mergeCells('B3:D3');
  const noteCell = wsSummary.getCell('B3');
  noteCell.value = 'Ringkasan operasional bulanan (tanpa harga modal & laba)';
  noteCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: TEXT_MUTED } };
  noteCell.alignment = { vertical: 'top', horizontal: 'left' };

  // Bottom border line on kop
  for (let c = 1; c <= 4; c++) {
    wsSummary.getRow(3).getCell(c).border = {
      bottom: { style: 'medium', color: { argb: KDKMP_RED } },
    };
  }

  // Table header
  styleHeaderRow(wsSummary.getRow(5), ['No', 'Uraian Ringkasan', 'Nilai', 'Keterangan']);

  const summaryItems: Array<{
    label: string;
    value: number;
    isCurrency: boolean;
    note: string;
    highlight?: boolean;
    warn?: boolean;
  }> = [
    {
      label: 'Total Omset',
      value: report.totalOmset,
      isCurrency: true,
      note: 'Seluruh penjualan bulan ini',
    },
    {
      label: 'Total Ditransfer ke Agrinas',
      value: report.agrinasTransferredTotal,
      isCurrency: true,
      note: 'Setoran omset ke Agrinas (default hari yang sama)',
    },
    {
      label: 'Selisih Belum Ditransfer',
      value: report.agrinasDiffTotal,
      isCurrency: true,
      note:
        report.agrinasDiffTotal === 0
          ? 'Sesuai omset (Rp 0)'
          : 'Total Omset dikurangi Sudah Ditransfer',
      warn: report.agrinasDiffTotal > 0,
    },
    {
      label: 'Jumlah Hari yang Bukti Transfernya Belum Ada',
      value: report.agrinasMissingProofDays,
      isCurrency: false,
      note:
        report.agrinasMissingProofDays === 0
          ? 'Semua hari beromset sudah ada bukti'
          : 'Cek baris kuning di Sheet Setoran ke Agrinas',
      warn: report.agrinasMissingProofDays > 0,
    },
    {
      label: 'Jumlah Transaksi',
      value: report.transactionCount,
      isCurrency: false,
      note: 'Transaksi penjualan tercatat',
    },
    {
      label: 'Total Item Terjual',
      value: report.totalItemSold,
      isCurrency: false,
      note: 'Total unit barang terjual',
    },
    {
      label: 'Rata-rata Omset per Hari',
      value: report.avgOmsetPerDay,
      isCurrency: true,
      note:
        report.activeSalesDays > 0
          ? `Dibagi ${report.activeSalesDays} hari aktif berjualan`
          : 'Belum ada hari berjualan',
    },
    {
      label: 'Jumlah Penerimaan Barang',
      value: report.receiptCount,
      isCurrency: false,
      note: 'Surat terima barang aktif',
    },
    {
      label: 'Nilai Barang Masuk',
      value: report.incomingValue,
      isCurrency: true,
      note: 'Total nilai surat terima bulan ini',
    },
    {
      label: 'Jumlah Jenis Produk',
      value: report.productTypeCount,
      isCurrency: false,
      note: 'Produk terdaftar di sistem',
    },
    {
      label: 'Nilai Sisa Stok',
      value: report.totalStockValue,
      isCurrency: true,
      note: 'Sisa stok × harga jual saat ini',
    },
    {
      label: 'Kas Masuk',
      value: report.cashInTotal,
      isCurrency: true,
      note:
        report.cashClosingCount > 0
          ? `Tunai + QRIS + Transfer (${report.cashClosingCount} tutup kas)`
          : 'Belum ada tutup kas bulan ini',
    },
    {
      label: 'Kas Keluar',
      value: report.cashOutTotal,
      isCurrency: true,
      note: 'Pengeluaran operasional (tutup kas)',
    },
    {
      label: 'Sisa Kas Bulan Ini',
      value: report.cashRemaining,
      isCurrency: true,
      note: 'Kas Masuk dikurangi Kas Keluar',
      highlight: true,
    },
  ];

  summaryItems.forEach((item, idx) => {
    const row = wsSummary.addRow([idx + 1, item.label, item.value, item.note]);
    row.height = item.highlight ? 25 : 22;
    const bg = item.highlight
      ? KDKMP_RED_SOFT
      : item.warn
      ? 'FFFEF08A'
      : idx % 2 === 1
      ? ZEBRA_BG
      : 'FFFFFFFF';
    row.eachCell((cell, colNum) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = item.highlight
        ? totalBorder
        : item.warn
        ? thinBorder('FFEAB308')
        : thinBorder(BORDER_SLATE);
      cell.font = {
        name: 'Calibri',
        size: item.highlight ? 11 : 10.5,
        bold: Boolean(item.highlight) || Boolean(item.warn) || colNum === 3,
        color: {
          argb: item.highlight ? KDKMP_RED_DARK : item.warn ? 'FF713F12' : TEXT_DARK,
        },
      };
      if (colNum === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (colNum === 3) {
        cell.alignment = { vertical: 'middle', horizontal: item.isCurrency ? 'right' : 'center' };
        cell.numFmt = item.isCurrency ? RUPIAH_FMT : INT_FMT;
      } else {
        cell.font = {
          name: 'Calibri',
          size: 9.5,
          italic: !item.highlight && !item.warn,
          color: {
            argb: item.highlight ? KDKMP_RED_DARK : item.warn ? 'FF854D0E' : TEXT_MUTED,
          },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  // Signature block: Left = Manager, Right = Ketua Pengurus
  wsSummary.addRow([]);
  wsSummary.addRow([]);
  const sigTitleRow = wsSummary.addRow(['', 'Mengetahui,', '', 'Glagaharum, .................. 20..']);
  sigTitleRow.getCell(2).font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_MUTED } };
  sigTitleRow.getCell(2).alignment = { horizontal: 'center' };
  sigTitleRow.getCell(4).font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_MUTED } };
  sigTitleRow.getCell(4).alignment = { horizontal: 'center' };

  const sigRoleRow = wsSummary.addRow(['', 'Manager', '', 'Ketua Pengurus']);
  sigRoleRow.height = 20;
  sigRoleRow.getCell(2).font = { name: 'Calibri', size: 11, bold: true, color: { argb: TEXT_DARK } };
  sigRoleRow.getCell(2).alignment = { horizontal: 'center' };
  sigRoleRow.getCell(4).font = { name: 'Calibri', size: 11, bold: true, color: { argb: TEXT_DARK } };
  sigRoleRow.getCell(4).alignment = { horizontal: 'center' };

  wsSummary.addRow([]).height = 22;
  wsSummary.addRow([]).height = 22;

  const sigLineRow = wsSummary.addRow(['', '( ________________________ )', '', '( ________________________ )']);
  sigLineRow.getCell(2).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: TEXT_DARK } };
  sigLineRow.getCell(2).alignment = { horizontal: 'center' };
  sigLineRow.getCell(4).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: TEXT_DARK } };
  sigLineRow.getCell(4).alignment = { horizontal: 'center' };

  const sigDateRow = wsSummary.addRow(['', 'Tanggal: .... / .... / ........', '', 'Tanggal: .... / .... / ........']);
  sigDateRow.getCell(2).font = { name: 'Calibri', size: 9.5, color: { argb: TEXT_MUTED } };
  sigDateRow.getCell(2).alignment = { horizontal: 'center' };
  sigDateRow.getCell(4).font = { name: 'Calibri', size: 9.5, color: { argb: TEXT_MUTED } };
  sigDateRow.getCell(4).alignment = { horizontal: 'center' };

  // ================= SHEET 2: RINCIAN PRODUK TERJUAL =================
  const wsSold = workbook.addWorksheet('Rincian Produk Terjual', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleSubSheetTitle(
    wsSold,
    'F',
    'Rincian Produk Terjual - KDKMP Glagaharum',
    `Periode: ${report.periodLabel}`
  );
  styleHeaderRow(wsSold.getRow(4), [
    'No',
    'Nama Produk',
    'Satuan',
    'Harga Jual',
    'Jumlah Terjual',
    'Total Omset',
  ]);

  report.soldProductRows.forEach((p, idx) => {
    const r = wsSold.addRow([
      p.no,
      p.productName,
      p.unit,
      p.hargaJual,
      p.totalQty,
      p.totalOmset,
    ]);
    r.height = 21;
    const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = thinBorder(BORDER_SLATE);
      if (colNum === 1 || colNum === 3 || colNum === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNum === 1 || colNum === 5) cell.numFmt = INT_FMT;
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = RUPIAH_FMT;
      }
    });
  });

  wsSold.autoFilter =
    report.soldProductRows.length > 0
      ? `A4:F${4 + report.soldProductRows.length}`
      : 'A4:F4';

  const soldTotalRow = wsSold.addRow([
    'TOTAL',
    '',
    '',
    '',
    report.totalItemSold,
    report.totalOmset,
  ]);
  soldTotalRow.height = 24;
  wsSold.mergeCells(`A${soldTotalRow.number}:D${soldTotalRow.number}`);
  wsSold.getCell(`A${soldTotalRow.number}`).value = 'TOTAL';
  soldTotalRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: KDKMP_RED_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED_SOFT } };
    cell.border = totalBorder;
    if (colNum <= 4) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colNum === 5) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.numFmt = INT_FMT;
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = RUPIAH_FMT;
    }
  });
  autoFitColumns(wsSold, 6, [4, 6], { 1: 7, 2: 28, 3: 11, 4: 16, 5: 16, 6: 20 });

  // ================= SHEET 3: BARANG MASUK =================
  const wsIn = workbook.addWorksheet('Barang Masuk', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleSubSheetTitle(
    wsIn,
    'I',
    'Laporan Barang Masuk - KDKMP Glagaharum',
    `Periode: ${report.periodLabel}`
  );
  styleHeaderRow(wsIn.getRow(4), [
    'Tanggal Diterima',
    'Jam',
    'Nama Produk',
    'Jumlah',
    'Satuan',
    'Pengirim',
    'Dari Supplier/Instansi',
    'Diterima Oleh',
    'Kondisi',
  ]);

  report.goodsInRows.forEach((row, idx) => {
    const r = wsIn.addRow([
      row.dateLabel,
      row.timeStr,
      row.productName,
      row.qty,
      row.unit,
      row.sender,
      row.supplier,
      row.receivedBy,
      row.condition,
    ]);
    r.height = 21;
    const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = thinBorder(BORDER_SLATE);
      if (colNum === 2 || colNum === 4 || colNum === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNum === 4) cell.numFmt = INT_FMT;
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  wsIn.autoFilter =
    report.goodsInRows.length > 0 ? `A4:I${4 + report.goodsInRows.length}` : 'A4:I4';

  const inTotalRow = wsIn.addRow([
    `TOTAL PENERIMAAN (${report.receiptCount} surat terima)`,
    '',
    '',
    report.totalIncomingQty,
    'unit',
    '',
    '',
    '',
    '',
  ]);
  inTotalRow.height = 24;
  wsIn.mergeCells(`A${inTotalRow.number}:C${inTotalRow.number}`);
  wsIn.mergeCells(`F${inTotalRow.number}:I${inTotalRow.number}`);
  inTotalRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: KDKMP_RED_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED_SOFT } };
    cell.border = totalBorder;
    if (colNum === 4 || colNum === 5) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      if (colNum === 4) cell.numFmt = INT_FMT;
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });
  autoFitColumns(wsIn, 9, [], {
    1: 20,
    2: 9,
    3: 26,
    4: 11,
    5: 10,
    6: 22,
    7: 22,
    8: 18,
    9: 16,
  });

  // ================= SHEET 4: SISA STOK (HARGA JUAL SAJA) =================
  const wsStock = workbook.addWorksheet('Sisa Stok', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleSubSheetTitle(
    wsStock,
    'G',
    'Sisa Stok Produk - KDKMP Glagaharum',
    `Posisi stok per ${report.periodLabel} (dinilai dengan Harga Jual)`
  );
  styleHeaderRow(wsStock.getRow(4), [
    'No',
    'Nama Produk',
    'Sisa Stok',
    'Satuan',
    'Harga Jual',
    'Nilai Stok',
    'Keterangan',
  ]);

  report.stockRows.forEach((p, idx) => {
    const r = wsStock.addRow([
      p.no,
      p.productName,
      p.remainingStock,
      p.unit,
      p.hargaJual,
      p.stockValue,
      p.statusLabel,
    ]);
    r.height = 21;
    const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = thinBorder(BORDER_SLATE);
      if (colNum === 1 || colNum === 3 || colNum === 4 || colNum === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNum === 1 || colNum === 3) cell.numFmt = INT_FMT;
      } else if (colNum === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = RUPIAH_FMT;
      }
      if (colNum === 7) {
        if (p.statusLabel === 'Habis') {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: KDKMP_RED } };
        } else if (p.statusLabel === 'Stok Menipis') {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
        } else {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF047857' } };
        }
      }
    });
  });

  wsStock.autoFilter =
    report.stockRows.length > 0 ? `A4:G${4 + report.stockRows.length}` : 'A4:G4';

  const stockTotalRow = wsStock.addRow([
    'TOTAL',
    '',
    report.totalRemainingUnits,
    'unit',
    '',
    report.totalStockValue,
    '',
  ]);
  stockTotalRow.height = 24;
  wsStock.mergeCells(`A${stockTotalRow.number}:B${stockTotalRow.number}`);
  wsStock.getCell(`A${stockTotalRow.number}`).value = 'TOTAL';
  stockTotalRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: KDKMP_RED_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED_SOFT } };
    cell.border = totalBorder;
    if (colNum <= 2) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colNum === 3 || colNum === 4) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      if (colNum === 3) cell.numFmt = INT_FMT;
    } else if (colNum === 6) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = RUPIAH_FMT;
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });
  autoFitColumns(wsStock, 7, [5, 6], {
    1: 7,
    2: 28,
    3: 13,
    4: 11,
    5: 16,
    6: 20,
    7: 15,
  });

  // ================= SHEET 5: SETORAN KE AGRINAS =================
  const wsAgrinas = workbook.addWorksheet('Setoran ke Agrinas', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleSubSheetTitle(
    wsAgrinas,
    'G',
    'Setoran ke Agrinas - KDKMP Glagaharum',
    `Periode: ${report.periodLabel} (baris kuning = omset ada, bukti transfer belum ada)`
  );
  styleHeaderRow(wsAgrinas.getRow(4), [
    'Tanggal',
    'Omset Hari Itu',
    'Sudah Ditransfer',
    'Selisih',
    'Tanggal & Jam Transfer',
    'No. Ref / Keterangan',
    'Bukti Transfer',
  ]);

  const WARN_YELLOW_BG = 'FFFEF08A';
  const WARN_YELLOW_BORDER = 'FFEAB308';
  const WARN_TEXT = 'FF713F12';

  report.agrinasRows.forEach((a, idx) => {
    const r = wsAgrinas.addRow([
      a.dateLabel,
      a.omset,
      a.sudahDitransfer,
      a.selisih,
      a.transferDateTime,
      a.refNote,
      a.buktiLabel,
    ]);
    r.height = 22;
    const bg = a.needsWarning ? WARN_YELLOW_BG : idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    const bdr = a.needsWarning ? thinBorder(WARN_YELLOW_BORDER) : thinBorder(BORDER_SLATE);

    r.eachCell((cell, colNum) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = bdr;
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: colNum === 7 && a.needsWarning,
        color: { argb: a.needsWarning ? WARN_TEXT : TEXT_DARK },
      };
      if (colNum === 2 || colNum === 3 || colNum === 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = RUPIAH_FMT;
      } else if (colNum === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (a.hasProof) {
          cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
        } else if (a.needsWarning) {
          cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: WARN_TEXT } };
        }
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  wsAgrinas.autoFilter =
    report.agrinasRows.length > 0 ? `A4:G${4 + report.agrinasRows.length}` : 'A4:G4';

  const agrinasTotalRow = wsAgrinas.addRow([
    'TOTAL SETORAN KE AGRINAS',
    report.totalOmset,
    report.agrinasTransferredTotal,
    report.agrinasDiffTotal,
    '',
    '',
    report.agrinasMissingProofDays === 0
      ? 'Lengkap'
      : `${report.agrinasMissingProofDays} hari belum ada bukti`,
  ]);
  agrinasTotalRow.height = 24;
  wsAgrinas.mergeCells(`E${agrinasTotalRow.number}:F${agrinasTotalRow.number}`);
  agrinasTotalRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: KDKMP_RED_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED_SOFT } };
    cell.border = totalBorder;
    if (colNum === 1) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colNum === 2 || colNum === 3 || colNum === 4) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = RUPIAH_FMT;
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });
  autoFitColumns(wsAgrinas, 7, [2, 3, 4], {
    1: 22,
    2: 18,
    3: 18,
    4: 16,
    5: 26,
    6: 24,
    7: 22,
  });

  return workbook;
}

export async function downloadManagerReportExcel(
  report: ManagerMonthlyReport
): Promise<void> {
  let logoBuffer: ArrayBuffer | null = null;
  try {
    const resp = await fetch('/logo-kdkmp.png');
    if (resp.ok) {
      logoBuffer = await resp.arrayBuffer();
    }
  } catch {
    logoBuffer = null;
  }

  const workbook = await buildManagerReportWorkbook(report, logoBuffer);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = report.filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
