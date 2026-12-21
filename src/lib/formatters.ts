import { Timestamp } from 'firebase/firestore';

export function formatRupiah(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID').format(safe);
}

export function formatDateTime(ts?: Timestamp | Date | null): string {
  if (!ts) return '-';
  const date = ts instanceof Timestamp ? ts.toDate() : ts;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function isTodayTimestamp(ts?: Timestamp | null): boolean {
  if (!ts) return false;
  const d = ts.toDate();
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function getLocalDateInput(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateInput(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateInput(d);
}

export function getCurrentTimeInput(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDateShortId(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function getTimestampLocalDate(ts?: Timestamp | null): string {
  if (!ts) return '';
  return getLocalDateInput(ts.toDate());
}

export function getSaleDateString(sale: { saleDate?: string; createdAt?: Timestamp }): string {
  if (sale.saleDate && /^\d{4}-\d{2}-\d{2}$/.test(sale.saleDate)) {
    return sale.saleDate;
  }
  return getTimestampLocalDate(sale.createdAt);
}

export function getSaleInputDateString(sale: { inputDate?: string; createdAt?: Timestamp }): string {
  if (sale.inputDate && /^\d{4}-\d{2}-\d{2}$/.test(sale.inputDate)) {
    return sale.inputDate;
  }
  return getTimestampLocalDate(sale.createdAt);
}

export function isBackdatedSale(sale: {
  isBackdated?: boolean;
  saleDate?: string;
  inputDate?: string;
  createdAt?: Timestamp;
}): boolean {
  if (sale.isBackdated === true) return true;
  if (!sale.saleDate) return false;
  const inputDate = getSaleInputDateString(sale);
  if (!inputDate) return false;
  return sale.saleDate < inputDate;
}

export function generateEan13Barcode(): string {
  // Indonesian retail prefix 899 + 9 random digits + EAN-13 check digit
  const prefix = '899';
  let body = prefix;
  for (let i = 0; i < 9; i++) {
    body += Math.floor(Math.random() * 10).toString();
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(body[i], 10);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${body}${checkDigit}`;
}

export function makeSafeDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, 128);
}
