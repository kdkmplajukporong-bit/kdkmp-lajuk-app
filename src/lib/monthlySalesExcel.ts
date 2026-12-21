import ExcelJS from 'exceljs';
import { getSaleDateString } from './formatters';
import { Product, Sale } from '../types';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export interface MonthlyDailyRow {
  dateStr: string; // YYYY-MM-DD
  dateLabel: string; // e.g. 21 Desember 2026
  transactionCount: number;
  totalQty: number;
  totalOmset: number;
}

export interface MonthlyProductRow {
  no: number;
  productId: string;
  productName: string;
  unit: string;
  hargaJual: number;
  totalQty: number;
  totalOmset: number;
}

export interface MonthlyDetailRow {
  dateStr: string;
  dateLabel: string;
  timeStr: string;
  productName: string;
  unit: string;
  hargaJual: number;
  qty: number;
  subtotal: number;
  cashierName: string;
  createdAtMillis: number;
}

export interface MonthlySalesReport {
  month: number; // 1..12
  year: number;
  monthName: string;
  periodLabel: string; // e.g. Desember 2026
  filename: string;
  transactionCount: number;
  totalQty: number;
  totalOmset: number;
  dailyRows: MonthlyDailyRow[];
  productRows: MonthlyProductRow[];
  detailRows: MonthlyDetailRow[];
}

export function formatIndoFullDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const monthName = MONTH_NAMES_ID[(m || 1) - 1] || '';
  return `${d} ${monthName} ${y}`;
}

export function getSaleTimeLabel(sale: Sale): string {
  if (sale.saleTime && /^\d{2}:\d{2}/.test(sale.saleTime.trim())) {
    return sale.saleTime.trim().slice(0, 5);
  }
  if (sale.createdAt) {
    try {
      const dt = sale.createdAt.toDate();
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    } catch {
      return '-';
    }
  }
  return '-';
}

export function buildMonthlyExcelFilename(month: number, year: number): string {
  const monthName = MONTH_NAMES_ID[Math.max(0, Math.min(11, month - 1))] || 'Bulan';
  return `Rekap-Penjualan-KDKMP-Glagaharum-${monthName}-${year}.xlsx`;
}

export function buildMonthlySalesReport(
  sales: Sale[],
  products: Product[],
  month: number,
  year: number
): MonthlySalesReport {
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

  // Normalize every sale record in the target month once so all 3 sheets
  // and the on-screen summary share the exact same numbers.
  const detailRows: MonthlyDetailRow[] = [];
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

    detailRows.push({
      dateStr,
      dateLabel: formatIndoFullDate(dateStr),
      timeStr: getSaleTimeLabel(sale),
      productName,
      unit,
      hargaJual,
      qty,
      subtotal,
      cashierName: (sale.cashierName || '-').trim(),
      createdAtMillis: sale.createdAt?.toMillis() ?? 0,
    });
  }

  // Sort Sheet 3 chronologically (oldest -> newest)
  detailRows.sort((a, b) => {
    if (a.dateStr !== b.dateStr) return a.dateStr.localeCompare(b.dateStr);
    if (a.timeStr !== b.timeStr) return a.timeStr.localeCompare(b.timeStr);
    if (a.createdAtMillis !== b.createdAtMillis) return a.createdAtMillis - b.createdAtMillis;
    return a.productName.localeCompare(b.productName, 'id');
  });

  // Aggregate Sheet 1: Rekap Harian
  const dailyMap = new Map<string, MonthlyDailyRow>();
  for (const row of detailRows) {
    const existing = dailyMap.get(row.dateStr);
    if (existing) {
      existing.transactionCount += 1;
      existing.totalQty += row.qty;
      existing.totalOmset += row.subtotal;
    } else {
      dailyMap.set(row.dateStr, {
        dateStr: row.dateStr,
        dateLabel: row.dateLabel,
        transactionCount: 1,
        totalQty: row.qty,
        totalOmset: row.subtotal,
      });
    }
  }
  const dailyRows = Array.from(dailyMap.values()).sort((a, b) =>
    a.dateStr.localeCompare(b.dateStr)
  );

  // Aggregate Sheet 2: Rincian Produk
  const productMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      unit: string;
      totalQty: number;
      totalOmset: number;
      distinctPrices: Set<number>;
      lastPrice: number;
    }
  >();
  for (const row of detailRows) {
    const key = row.productName.toLowerCase();
    const existing = productMap.get(key);
    if (existing) {
      existing.totalQty += row.qty;
      existing.totalOmset += row.subtotal;
      existing.distinctPrices.add(row.hargaJual);
      existing.lastPrice = row.hargaJual;
    } else {
      productMap.set(key, {
        productId: key,
        productName: row.productName,
        unit: row.unit,
        totalQty: row.qty,
        totalOmset: row.subtotal,
        distinctPrices: new Set([row.hargaJual]),
        lastPrice: row.hargaJual,
      });
    }
  }

  const productRows: MonthlyProductRow[] = Array.from(productMap.values())
    .map((p) => ({
      no: 0,
      productId: p.productId,
      productName: p.productName,
      unit: p.unit,
      // Use exact unit price when consistent; weighted average if price changed during the month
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

  const transactionCount = detailRows.length;
  const totalQty = detailRows.reduce((sum, r) => sum + r.qty, 0);
  const totalOmset = detailRows.reduce((sum, r) => sum + r.subtotal, 0);

  return {
    month: safeMonth,
    year,
    monthName,
    periodLabel,
    filename: buildMonthlyExcelFilename(safeMonth, year),
    transactionCount,
    totalQty,
    totalOmset,
    dailyRows,
    productRows,
    detailRows,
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

function styleTitleBlock(
  sheet: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  subtitle: string
): void {
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = sheet.getCell('A1');
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: KDKMP_RED } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells(`A2:${lastColLetter}2`);
  const subCell = sheet.getCell('A2');
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: TEXT_MUTED } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 20;

  sheet.getRow(3).height = 8;
}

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

function autoFitColumns(
  sheet: ExcelJS.Worksheet,
  colCount: number,
  currencyCols: number[],
  minWidths: Record<number, number> = {}
): void {
  const currencySet = new Set(currencyCols);
  for (let colIdx = 1; colIdx <= colCount; colIdx++) {
    let maxLen = minWidths[colIdx] ?? 10;
    const col = sheet.getColumn(colIdx);
    col.eachCell({ includeEmpty: false }, (cell, rowNum) => {
      // Skip merged title rows (1 and 2) so they don't distort column A width
      if (rowNum <= 2) return;
      const val = cell.value;
      if (val === null || val === undefined) return;
      let textLen = 0;
      if (typeof val === 'number') {
        const formatted = val.toLocaleString('id-ID');
        textLen = currencySet.has(colIdx) ? formatted.length + 4 : formatted.length;
      } else {
        textLen = String(val).length;
      }
      if (textLen > maxLen) maxLen = textLen;
    });
    col.width = Math.min(Math.max(maxLen + 4, minWidths[colIdx] ?? 12), 54);
  }
}

export async function buildMonthlySalesWorkbook(
  report: MonthlySalesReport
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KDKMP GLAGAHARUM';
  workbook.created = new Date();

  // ================= SHEET 1: REKAP HARIAN =================
  const wsDaily = workbook.addWorksheet('Rekap Harian', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleTitleBlock(
    wsDaily,
    'D',
    'Rekap Penjualan KDKMP Glagaharum',
    `Periode: ${report.periodLabel}`
  );
  styleHeaderRow(wsDaily.getRow(4), [
    'Tanggal',
    'Jumlah Transaksi',
    'Total Item Terjual',
    'Total Omset',
  ]);

  report.dailyRows.forEach((d, idx) => {
    const r = wsDaily.addRow([d.dateLabel, d.transactionCount, d.totalQty, d.totalOmset]);
    r.height = 21;
    const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = thinBorder(BORDER_SLATE);
      if (colNum === 1) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (colNum === 2 || colNum === 3) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = INT_FMT;
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = RUPIAH_FMT;
      }
    });
  });

  const dailyLastDataRow = 4 + report.dailyRows.length;
  if (report.dailyRows.length > 0) {
    wsDaily.autoFilter = `A4:D${dailyLastDataRow}`;
  } else {
    wsDaily.autoFilter = 'A4:D4';
  }

  const dailyTotalRow = wsDaily.addRow([
    'TOTAL OMSET 1 BULAN',
    report.transactionCount,
    report.totalQty,
    report.totalOmset,
  ]);
  dailyTotalRow.height = 24;
  dailyTotalRow.eachCell((cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: KDKMP_RED_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED_SOFT } };
    cell.border = totalBorder;
    if (colNum === 1) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colNum === 2 || colNum === 3) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.numFmt = INT_FMT;
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = RUPIAH_FMT;
    }
  });

  autoFitColumns(wsDaily, 4, [4], { 1: 24, 2: 18, 3: 20, 4: 22 });

  // ================= SHEET 2: RINCIAN PRODUK =================
  const wsProduct = workbook.addWorksheet('Rincian Produk', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleTitleBlock(
    wsProduct,
    'F',
    'Rincian Produk Terjual - KDKMP Glagaharum',
    `Periode: ${report.periodLabel}`
  );
  styleHeaderRow(wsProduct.getRow(4), [
    'No',
    'Nama Produk',
    'Satuan',
    'Harga Jual',
    'Jumlah Terjual 1 Bulan',
    'Total Omset Produk',
  ]);

  report.productRows.forEach((p, idx) => {
    const r = wsProduct.addRow([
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

  const prodLastDataRow = 4 + report.productRows.length;
  wsProduct.autoFilter =
    report.productRows.length > 0 ? `A4:F${prodLastDataRow}` : 'A4:F4';

  const prodTotalRow = wsProduct.addRow([
    '',
    'TOTAL',
    '',
    '',
    report.totalQty,
    report.totalOmset,
  ]);
  prodTotalRow.height = 24;
  wsProduct.mergeCells(`A${prodTotalRow.number}:D${prodTotalRow.number}`);
  const prodTotalLabel = wsProduct.getCell(`A${prodTotalRow.number}`);
  prodTotalLabel.value = 'TOTAL';
  prodTotalRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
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

  autoFitColumns(wsProduct, 6, [4, 6], { 1: 7, 2: 28, 3: 11, 4: 17, 5: 22, 6: 22 });

  // ================= SHEET 3: DETAIL TRANSAKSI =================
  const wsDetail = workbook.addWorksheet('Detail Transaksi', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  styleTitleBlock(
    wsDetail,
    'H',
    'Detail Transaksi - KDKMP Glagaharum',
    `Periode: ${report.periodLabel}`
  );
  styleHeaderRow(wsDetail.getRow(4), [
    'Tanggal',
    'Jam',
    'Nama Produk',
    'Satuan',
    'Harga',
    'Jumlah',
    'Subtotal',
    'Kasir / User',
  ]);

  report.detailRows.forEach((row, idx) => {
    const r = wsDetail.addRow([
      row.dateLabel,
      row.timeStr,
      row.productName,
      row.unit,
      row.hargaJual,
      row.qty,
      row.subtotal,
      row.cashierName,
    ]);
    r.height = 21;
    const bg = idx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.border = thinBorder(BORDER_SLATE);
      if (colNum === 2 || colNum === 4 || colNum === 6) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (colNum === 6) cell.numFmt = INT_FMT;
      } else if (colNum === 5 || colNum === 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = RUPIAH_FMT;
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  const detailLastDataRow = 4 + report.detailRows.length;
  wsDetail.autoFilter =
    report.detailRows.length > 0 ? `A4:H${detailLastDataRow}` : 'A4:H4';

  const detailTotalRow = wsDetail.addRow([
    'TOTAL OMSET',
    '',
    '',
    '',
    '',
    report.totalQty,
    report.totalOmset,
    '',
  ]);
  detailTotalRow.height = 24;
  wsDetail.mergeCells(`A${detailTotalRow.number}:E${detailTotalRow.number}`);
  wsDetail.getCell(`A${detailTotalRow.number}`).value = 'TOTAL OMSET';
  detailTotalRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: KDKMP_RED_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KDKMP_RED_SOFT } };
    cell.border = totalBorder;
    if (colNum <= 5) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colNum === 6) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.numFmt = INT_FMT;
    } else if (colNum === 7) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = RUPIAH_FMT;
    } else {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });

  autoFitColumns(wsDetail, 8, [5, 7], {
    1: 20,
    2: 9,
    3: 28,
    4: 11,
    5: 16,
    6: 10,
    7: 18,
    8: 20,
  });

  return workbook;
}

export async function downloadMonthlySalesExcel(
  report: MonthlySalesReport
): Promise<void> {
  const workbook = await buildMonthlySalesWorkbook(report);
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
