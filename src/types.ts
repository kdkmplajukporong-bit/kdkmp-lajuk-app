import { Timestamp } from 'firebase/firestore';

export type TabId = 'dashboard' | 'barang' | 'kategori' | 'penjualan' | 'penerimaan';

export const STORE_ID = 'kdkmp-glagaharum';
export const ADMIN_EMAIL = 'pradanaical@gmail.com';

export const DEFAULT_CATEGORIES: Array<{ name: string; description: string }> = [
  { name: 'Sembako', description: 'Beras, minyak goreng, gula, tepung, telur, dan kebutuhan pokok' },
  { name: 'Makanan & Minuman', description: 'Snack, minuman kemasan, kopi, teh, dan susu' },
  { name: 'Rokok', description: 'Produk tembakau dan rokok berbagai merek' },
  { name: 'Kebutuhan Rumah', description: 'Sabun cuci, deterjen, pembersih lantai, dan perlengkapan rumah' },
  { name: 'Kesehatan & Perawatan', description: 'Obat-obatan ringan, sabun mandi, pasta gigi, dan perawatan diri' },
  { name: 'Pertanian & Ternak', description: 'Pupuk, benih, pakan ternak, dan alat pertanian' },
  { name: 'Lain-lain', description: 'Barang dagangan umum lainnya' },
];

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'staff' | 'admin';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  storeId: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type StockSource = 'display' | 'gudang';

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

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
