import { Timestamp } from 'firebase/firestore';

export type TabId = 'dashboard' | 'barang' | 'kategori' | 'penjualan' | 'penerimaan' | 'tutup_kas' | 'rekap_excel' | 'laporan_manager';

export const STORE_ID = 'kdkmp-lajuk-porong';
export const ADMIN_EMAIL = 'kdkmplajukporong@gmail.com';

export const DEFAULT_CATEGORIES: Array<{ name: string; description: string }> = [
  { name: 'Sembako', description: 'Beras, minyak goreng, gula, tepung, telur, dan kebutuhan pokok' },
  { name: 'Makanan & Minuman', description: 'Snack, minuman kemasan, kopi, teh, dan susu' },
  { name: 'Rokok', description: 'Produk tembakau dan rokok berbagai merek' },
  { name: 'Kebutuhan Rumah', description: 'Sabun cuci, deterjen, pembersih lantai, dan perlengkapan rumah' },
  { name: 'Kesehatan & Perawatan', description: 'Obat-obatan ringan, sabun mandi, pasta gigi, dan perawatan diri' },
  { name: 'Pertanian & Ternak', description: 'Pupuk, benih, pakan ternak, dan alat pertanian' },
  { name: 'Lain-lain', description: 'Barang dagangan umum lainnya' },
];

export type UserRole = 'admin' | 'staff' | 'viewer';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AccountAccess {
  uid: string;
  email: string;
  displayName: string;
  role: 'viewer' | 'staff';
  active: boolean;
  allowExport: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PreviewLog {
  id: string;
  uid: string;
  name: string;
  storeId: string;
  enteredAt?: Timestamp;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  name: string;
  barcode: string;
  category: string;
  isiPerKarton: number;
  stokGudang: number;
  stokDisplay: number;
  minStok: number;
  hargaBeli: number;
  hargaJual: number;
  unit?: string;
  photoDataUrl?: string;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type StockSource = 'display' | 'gudang';
export type SalePaymentMethod = 'tunai' | 'qris' | 'transfer' | 'piutang';

export interface Sale {
  id: string;
  productId: string;
  productName: string;
  barcode: string;
  qty: number;
  stockSource: StockSource;
  hargaJual: number;
  hargaBeli: number;
  total: number;
  profit: number;
  note: string;
  cashierName: string;
  saleDate?: string; // YYYY-MM-DD (tanggal penjualan)
  saleTime?: string; // HH:mm (opsional)
  inputDate?: string; // YYYY-MM-DD (tanggal input asli)
  isBackdated?: boolean;
  stockBefore?: number;
  stockAfter?: number;
  stockShortfall?: number;
  paymentMethod?: SalePaymentMethod;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type GoodsReceiptStatus = 'active' | 'cancelled';

export const UNIT_OPTIONS = [
  'pcs',
  'kg',
  'gram',
  'liter',
  'ml',
  'dus',
  'karton',
  'sak',
  'pak',
  'bungkus',
  'botol',
  'kaleng',
  'lusin',
  'renceng',
];

export interface GoodsReceipt {
  id: string;
  receiptDate: string; // YYYY-MM-DD
  supplierName: string;
  receiptNumber: string;
  note: string;
  itemCount: number;
  totalQty: number;
  totalAmount: number;
  attachmentCount: number;
  itemsSummary?: string;
  status: GoodsReceiptStatus;
  createdByName: string;
  cancelledByName?: string;
  cancelReason?: string;
  cancelledAt?: Timestamp;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GoodsReceiptItem {
  id: string;
  receiptId: string;
  productId: string;
  productName: string;
  barcode: string;
  category: string;
  unit: string;
  qty: number;
  hargaBeli: number;
  subtotal: number;
  stockBefore: number;
  stockAfter: number;
  isNewProduct: boolean;
  cartonCount?: number;
  pcsPerCarton?: number;
  loosePcs?: number;
  totalPcs?: number;
  priceInputMode?: 'carton' | 'pcs';
  hargaPerKarton?: number;
  hargaPerPcs?: number;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GoodsReceiptAttachment {
  id: string;
  receiptId: string;
  name: string;
  mimeType: string;
  size: number;
  chunkCount: number;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockMutation {
  id: string;
  receiptDate: string;
  productId: string;
  productName: string;
  barcode: string;
  unit: string;
  type: 'receipt' | 'receipt_cancel' | 'sale';
  qtyChange: number;
  qtyAbs: number;
  stockBefore: number;
  stockAfter: number;
  receiptId: string;
  receiptNumber: string;
  supplierName: string;
  createdByName: string;
  saleDate?: string;
  saleTime?: string;
  saleId?: string;
  stockSource?: StockSource;
  isBackdated?: boolean;
  stockShortfall?: number;
  note?: string;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type CashClosingShift = 'Pagi' | 'Siang' | 'Malam' | 'Full Day';
export const CASH_CLOSING_SHIFTS: CashClosingShift[] = ['Pagi', 'Siang', 'Malam', 'Full Day'];

export type CashClosingDiffStatus = 'pas' | 'kurang' | 'lebih';
export type CashClosingStatus = 'active' | 'cancelled';

export interface CashClosing {
  id: string;
  closingDate: string; // YYYY-MM-DD (tanggal kas)
  inputDate: string; // YYYY-MM-DD (tanggal input asli)
  isBackdated: boolean;
  shift: CashClosingShift;
  cashierName: string;
  guardName: string;
  openingCash: number;
  totalOmzet: number;
  totalTunai: number;
  totalQris: number;
  totalTransfer: number;
  totalPiutang: number;
  transactionCount: number;
  totalExpense: number;
  expenseCount: number;
  expectedCash: number;
  actualCash: number;
  difference: number;
  diffStatus: CashClosingDiffStatus;
  attachmentCount: number;
  note: string;
  agrinasAmount?: number;
  agrinasTransferDate?: string; // YYYY-MM-DD
  agrinasTransferTime?: string; // HH:mm
  agrinasRefNote?: string;
  agrinasProofCount?: number;
  status: CashClosingStatus;
  createdByName: string;
  cancelledByName?: string;
  cancelReason?: string;
  cancelledAt?: Timestamp;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CashClosingExpense {
  id: string;
  closingId: string;
  description: string;
  amount: number;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
}

export interface CashClosingAttachment {
  id: string;
  closingId: string;
  name: string;
  mimeType: string;
  size: number;
  chunkCount: number;
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
