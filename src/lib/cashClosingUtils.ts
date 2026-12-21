import { CashClosingDiffStatus, Sale } from '../types';
import { getSaleDateString, isBackdatedSale } from './formatters';

export type PaymentBucket = 'tunai' | 'qris' | 'transfer' | 'piutang';

export interface DailySalesSummary {
  totalOmzet: number;
  totalTunai: number;
  totalQris: number;
  totalTransfer: number;
  totalPiutang: number;
  transactionCount: number;
  backdatedCount: number;
}

export function detectSalePaymentMethod(sale: Sale): PaymentBucket {
  const maybeExplicit = (sale as Sale & { paymentMethod?: string }).paymentMethod;
  if (maybeExplicit) {
    const lower = String(maybeExplicit).toLowerCase();
    if (lower.includes('qris')) return 'qris';
    if (lower.includes('transfer') || lower === 'tf' || lower.includes('bank')) return 'transfer';
    if (lower.includes('piutang') || lower.includes('bon') || lower.includes('hutang')) {
      return 'piutang';
    }
    if (lower.includes('tunai') || lower.includes('cash')) return 'tunai';
  }

  const note = (sale.note || '').toLowerCase();
  if (/\bqris\b/.test(note)) return 'qris';
  if (/\b(transfer|tf|bca|bri|bni|mandiri|bsi|seabank|bank|edc)\b/.test(note)) {
    return 'transfer';
  }
  if (/\b(piutang|bon|kasbon|hutang|kredit|tempo)\b/.test(note)) {
    return 'piutang';
  }
  return 'tunai';
}

export function summarizeSalesForDate(sales: Sale[], targetDate: string): DailySalesSummary {
  let totalOmzet = 0;
  let totalTunai = 0;
  let totalQris = 0;
  let totalTransfer = 0;
  let totalPiutang = 0;
  let transactionCount = 0;
  let backdatedCount = 0;

  for (const sale of sales) {
    if (getSaleDateString(sale) !== targetDate) continue;
    const amount = Number(sale.total || 0);
    totalOmzet += amount;
    transactionCount += 1;
    if (isBackdatedSale(sale)) {
      backdatedCount += 1;
    }

    const bucket = detectSalePaymentMethod(sale);
    if (bucket === 'qris') totalQris += amount;
    else if (bucket === 'transfer') totalTransfer += amount;
    else if (bucket === 'piutang') totalPiutang += amount;
    else totalTunai += amount;
  }

  return {
    totalOmzet,
    totalTunai,
    totalQris,
    totalTransfer,
    totalPiutang,
    transactionCount,
    backdatedCount,
  };
}

export function computeDiffStatus(difference: number): CashClosingDiffStatus {
  if (Math.abs(difference) < 0.01) return 'pas';
  return difference < 0 ? 'kurang' : 'lebih';
}
