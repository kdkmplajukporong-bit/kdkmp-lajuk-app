import { Timestamp } from 'firebase/firestore';

export type TabId = 'dashboard' | 'barang' | 'kategori' | 'penjualan';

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
