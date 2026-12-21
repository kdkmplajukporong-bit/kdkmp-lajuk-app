import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import {
  getCurrentTimeInput,
  getLocalDateInput,
  getSaleDateString,
  makeSafeDocId,
} from '../lib/formatters';
import { ImportedProductRow } from '../lib/excelUtils';
import { ADMIN_EMAIL, Category, DEFAULT_CATEGORIES, Product, Sale, SalePaymentMethod, StockSource, STORE_ID } from '../types';

export async function checkIsStoreAuthorized(user: User): Promise<boolean> {
  if (user.email === ADMIN_EMAIL && user.emailVerified) {
    return true;
  }
  try {
    const memberSnap = await getDoc(doc(db, 'storeMembers', user.uid));
    return memberSnap.exists();
  } catch {
    return false;
  }
}

export async function ensureUserProfileAndCategories(user: User): Promise<void> {
  if (!user.emailVerified) return;

  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Petugas').slice(0, 100);
      await setDoc(userRef, {
        uid: user.uid,
        email: (user.email || 'user@kdkmp.id').slice(0, 150),
        displayName,
        role: user.email === ADMIN_EMAIL ? 'admin' : 'staff',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  const metaRef = doc(db, 'userMeta', user.uid);
  try {
    const metaSnap = await getDoc(metaRef);
    if (!metaSnap.exists() || !metaSnap.data()?.seededCategories) {
      const batch = writeBatch(db);
      for (const cat of DEFAULT_CATEGORIES) {
        const catId = makeSafeDocId('cat');
        batch.set(doc(db, 'categories', catId), {
          name: cat.name.slice(0, 80),
          description: cat.description.slice(0, 200),
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(metaRef, {
        seededCategories: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userMeta/${user.uid}`);
  }
}

export function subscribeCategories(
  user: User,
  isStoreAuthorized: boolean,
  onData: (items: Category[]) => void,
  onError: (err: Error) => void
) {
  const colRef = collection(db, 'categories');
  const q = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(100))
    : query(colRef, where('ownerId', '==', user.uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Category[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Category, 'id'>),
      }));
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'categories');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeProducts(
  user: User,
  isStoreAuthorized: boolean,
  onData: (items: Product[]) => void,
  onError: (err: Error) => void
) {
  const colRef = collection(db, 'products');
  const q = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(500))
    : query(colRef, where('ownerId', '==', user.uid), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Product[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Product, 'id'>),
      }));
      list.sort((a, b) => a.name.localeCompare(b.name, 'id'));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'products');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeSales(
  user: User,
  isStoreAuthorized: boolean,
  onData: (items: Sale[]) => void,
  onError: (err: Error) => void
) {
  const colRef = collection(db, 'sales');
  const q = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(300))
    : query(colRef, where('ownerId', '==', user.uid), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Sale[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Sale, 'id'>),
      }));
      list.sort((a, b) => {
        const da = getSaleDateString(a);
        const dbDate = getSaleDateString(b);
        if (da !== dbDate) return dbDate.localeCompare(da);
        const taStr = a.saleTime || '';
        const tbStr = b.saleTime || '';
        if (taStr !== tbStr) return tbStr.localeCompare(taStr);
        const ta = a.createdAt?.toMillis() ?? 0;
        const tb = b.createdAt?.toMillis() ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'sales');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createCategory(
  user: User,
  input: { name: string; description: string }
): Promise<void> {
  const catId = makeSafeDocId('cat');
  const path = `categories/${catId}`;
  try {
    await setDoc(doc(db, 'categories', catId), {
      name: input.name.trim().slice(0, 80),
      description: input.description.trim().slice(0, 200),
      storeId: STORE_ID,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCategory(
  categoryId: string,
  input: { name: string; description: string }
): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'categories', categoryId), {
      name: input.name.trim().slice(0, 80),
      description: input.description.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface ProductInput {
  name: string;
  barcode: string;
  category: string;
  isiPerKarton: number;
  stokGudang: number;
  stokDisplay: number;
  minStok: number;
  hargaBeli: number;
  hargaJual: number;
  photoDataUrl?: string;
}

function normalizeProductPayload(input: ProductInput) {
  const base = {
    name: input.name.trim().slice(0, 150),
    barcode: input.barcode.trim().slice(0, 64),
    category: (input.category.trim() || 'Lain-lain').slice(0, 80),
    isiPerKarton: Math.min(100000, Math.max(1, Math.round(input.isiPerKarton || 1))),
    stokGudang: Math.min(10000000, Math.max(0, Math.round(input.stokGudang || 0))),
    stokDisplay: Math.min(10000000, Math.max(0, Math.round(input.stokDisplay || 0))),
    minStok: Math.min(1000000, Math.max(0, Math.round(input.minStok ?? 5))),
    hargaBeli: Math.min(1000000000, Math.max(0, Number(input.hargaBeli || 0))),
    hargaJual: Math.min(1000000000, Math.max(0, Number(input.hargaJual || 0))),
  };
  if (typeof input.photoDataUrl === 'string') {
    return {
      ...base,
      photoDataUrl: input.photoDataUrl.slice(0, 150000),
    };
  }
  return base;
}

export async function createProduct(user: User, input: ProductInput): Promise<void> {
  const prodId = makeSafeDocId('prd');
  const path = `products/${prodId}`;
  const clean = normalizeProductPayload(input);
  try {
    await setDoc(doc(db, 'products', prodId), {
      ...clean,
      storeId: STORE_ID,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(productId: string, input: ProductInput): Promise<void> {
  const path = `products/${productId}`;
  const clean = normalizeProductPayload(input);
  try {
    await updateDoc(doc(db, 'products', productId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importProductsBatch(
  user: User,
  rows: ImportedProductRow[],
  existingProducts: Product[],
  existingCategories: Category[]
): Promise<{ created: number; updated: number }> {
  const byBarcode = new Map<string, Product>();
  for (const p of existingProducts) {
    byBarcode.set(p.barcode.trim().toLowerCase(), p);
  }

  const knownCategories = new Set(existingCategories.map((c) => c.name.trim().toLowerCase()));
  const newCategoryNames = new Set<string>();

  for (const row of rows) {
    const catLower = row.category.trim().toLowerCase();
    if (catLower && !knownCategories.has(catLower)) {
      newCategoryNames.add(row.category.trim().slice(0, 80));
      knownCategories.add(catLower);
    }
  }

  let created = 0;
  let updated = 0;

  // Chunk writes into batches of 350 operations
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const catName of newCategoryNames) {
    const catId = makeSafeDocId('cat');
    ops.push((batch) => {
      batch.set(doc(db, 'categories', catId), {
        name: catName,
        description: 'Kategori hasil impor Excel',
        storeId: STORE_ID,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  for (const row of rows) {
    const clean = normalizeProductPayload(row);
    const match = byBarcode.get(clean.barcode.toLowerCase());
    if (match) {
      updated++;
      ops.push((batch) => {
        batch.update(doc(db, 'products', match.id), {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      created++;
      const prodId = makeSafeDocId('prd');
      ops.push((batch) => {
        batch.set(doc(db, 'products', prodId), {
          ...clean,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  try {
    for (let i = 0; i < ops.length; i += 350) {
      const batch = writeBatch(db);
      const slice = ops.slice(i, i + 350);
      for (const fn of slice) {
        fn(batch);
      }
      await batch.commit();
    }
    return { created, updated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products/import');
  }
}

export interface RecordSaleOptions {
  saleDate?: string; // YYYY-MM-DD
  saleTime?: string; // HH:mm
  allowInsufficientStock?: boolean;
}

export async function recordSaleBatch(
  user: User,
  product: Product,
  qty: number,
  stockSource: StockSource,
  note: string,
  options?: RecordSaleOptions
): Promise<void> {
  const safeQty = Math.min(1000000, Math.max(1, Math.round(qty)));
  const today = getLocalDateInput();
  const saleDate =
    options?.saleDate && /^\d{4}-\d{2}-\d{2}$/.test(options.saleDate)
      ? options.saleDate
      : today;

  if (saleDate > today) {
    throw new Error('Tanggal penjualan tidak boleh memilih tanggal masa depan / besok.');
  }

  const rawTime = options?.saleTime?.trim() || getCurrentTimeInput();
  const saleTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : getCurrentTimeInput();
  const isBackdated = saleDate < today;
  const allowInsufficientStock = options?.allowInsufficientStock === true;

  const saleId = makeSafeDocId('sls');
  const mutationId = makeSafeDocId('mut');
  const cleanNote = note.trim().slice(0, 250);
  const cashierName = (user.displayName || user.email?.split('@')[0] || 'Petugas').slice(0, 100);
  const productRef = doc(db, 'products', product.id);
  const saleRef = doc(db, 'sales', saleId);
  const mutationRef = doc(db, 'stockMutations', mutationId);

  try {
    await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(productRef);
      if (!prodSnap.exists()) {
        throw new Error('Data barang tidak ditemukan di database.');
      }

      const live = prodSnap.data() as Omit<Product, 'id'>;
      const stockBefore =
        stockSource === 'display' ? Number(live.stokDisplay || 0) : Number(live.stokGudang || 0);

      if (safeQty > stockBefore && !allowInsufficientStock) {
        throw new Error(
          `Stok ${stockSource === 'display' ? 'Display' : 'Gudang'} saat ini tidak mencukupi (tersedia ${stockBefore}, dijual ${safeQty}).`
        );
      }

      const stockShortfall = safeQty > stockBefore ? safeQty - stockBefore : 0;
      const stockAfter = Math.max(0, stockBefore - safeQty);
      const hargaJual = Number(live.hargaJual ?? product.hargaJual ?? 0);
      const hargaBeli = Number(live.hargaBeli ?? product.hargaBeli ?? 0);
      const total = safeQty * hargaJual;
      const profit = safeQty * (hargaJual - hargaBeli);
      const unit = (live.unit || product.unit || 'pcs').slice(0, 30);
      const productName = (live.name || product.name).slice(0, 150);
      const barcode = (live.barcode || product.barcode || '').slice(0, 64);

      tx.set(saleRef, {
        productId: product.id,
        productName,
        barcode,
        qty: safeQty,
        stockSource,
        hargaJual,
        hargaBeli,
        total,
        profit,
        note: cleanNote,
        cashierName,
        saleDate,
        saleTime,
        inputDate: today,
        isBackdated,
        stockBefore,
        stockAfter,
        stockShortfall,
        storeId: STORE_ID,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(productRef, {
        stokDisplay: stockSource === 'display' ? stockAfter : Number(live.stokDisplay || 0),
        stokGudang: stockSource === 'gudang' ? stockAfter : Number(live.stokGudang || 0),
        updatedAt: serverTimestamp(),
      });

      const mutationNoteParts = [
        isBackdated ? `Penjualan susulan tgl ${saleDate}` : `Penjualan tgl ${saleDate}`,
        stockShortfall > 0 ? `kurang stok ${stockShortfall}` : '',
        cleanNote,
      ].filter(Boolean);

      tx.set(mutationRef, {
        receiptDate: saleDate,
        saleDate,
        saleTime,
        saleId,
        stockSource,
        isBackdated,
        stockShortfall,
        note: mutationNoteParts.join(' · ').slice(0, 250),
        productId: product.id,
        productName,
        barcode,
        unit,
        type: 'sale',
        qtyChange: -safeQty,
        qtyAbs: safeQty,
        stockBefore,
        stockAfter,
        receiptId: saleId,
        receiptNumber: isBackdated ? 'PENJUALAN-SUSULAN' : 'PENJUALAN',
        supplierName: `Kasir (${stockSource === 'display' ? 'Display' : 'Gudang'})`,
        createdByName: cashierName,
        storeId: STORE_ID,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('tidak mencukupi') ||
      error.message.includes('masa depan') ||
      error.message.includes('tidak ditemukan')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `sales/${saleId}`);
  }
}

export interface CartSaleItemInput {
  productId: string;
  qty: number;
}

export interface RecordCartSalesOptions {
  saleDate?: string; // YYYY-MM-DD
  saleTime?: string; // HH:mm
  paymentMethod: SalePaymentMethod;
  note?: string;
}

const PAYMENT_LABEL_MAP: Record<SalePaymentMethod, string> = {
  tunai: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer',
  piutang: 'Piutang',
};

export async function recordCartSalesTransaction(
  user: User,
  items: CartSaleItemInput[],
  options: RecordCartSalesOptions
): Promise<void> {
  if (items.length === 0) {
    throw new Error('Keranjang masih kosong.');
  }

  const today = getLocalDateInput();
  const saleDate =
    options.saleDate && /^\d{4}-\d{2}-\d{2}$/.test(options.saleDate)
      ? options.saleDate
      : today;

  if (saleDate > today) {
    throw new Error('Tanggal penjualan tidak boleh memilih tanggal masa depan / besok.');
  }

  const rawTime = options.saleTime?.trim() || getCurrentTimeInput();
  const saleTime = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : getCurrentTimeInput();
  const isBackdated = saleDate < today;
  const paymentMethod: SalePaymentMethod = options.paymentMethod || 'tunai';
  const paymentLabel = PAYMENT_LABEL_MAP[paymentMethod];
  const userNote = (options.note || '').trim();
  const cleanNote = (
    userNote ? `${paymentLabel} · ${userNote}` : paymentLabel
  ).slice(0, 250);
  const cashierName = (user.displayName || user.email?.split('@')[0] || 'Petugas').slice(0, 100);

  // Merge duplicate productIds
  const merged = new Map<string, number>();
  for (const item of items) {
    const qty = Math.min(1000000, Math.max(0, Math.round(item.qty)));
    if (qty > 0) {
      merged.set(item.productId, (merged.get(item.productId) || 0) + qty);
    }
  }
  const entries = Array.from(merged.entries());
  if (entries.length === 0) {
    throw new Error('Jumlah barang dalam keranjang tidak valid.');
  }

  try {
    await runTransaction(db, async (tx) => {
      // 1. Read ALL referenced product docs FIRST
      const loaded = new Map<string, Omit<Product, 'id'>>();
      for (const [productId] of entries) {
        const snap = await tx.get(doc(db, 'products', productId));
        if (!snap.exists()) {
          throw new Error('Salah satu barang di keranjang tidak ditemukan di database.');
        }
        loaded.set(productId, snap.data() as Omit<Product, 'id'>);
      }

      // 2. Validate ALL stocks before writing
      for (const [productId, qty] of entries) {
        const live = loaded.get(productId)!;
        const totalAvail = Math.max(0, Number(live.stokDisplay || 0)) + Math.max(0, Number(live.stokGudang || 0));
        if (qty > totalAvail) {
          throw new Error(
            `Stok "${live.name}" tidak cukup, sisa ${totalAvail}.`
          );
        }
      }

      // 3. Deduct stock (Display first, then Gudang) and create Sale + StockMutation docs
      for (const [productId, qty] of entries) {
        const live = loaded.get(productId)!;
        const curDisplay = Math.max(0, Math.round(Number(live.stokDisplay || 0)));
        const curGudang = Math.max(0, Math.round(Number(live.stokGudang || 0)));
        const stockBefore = curDisplay + curGudang;

        const deductDisplay = Math.min(curDisplay, qty);
        const deductGudang = qty - deductDisplay;
        const nextDisplay = curDisplay - deductDisplay;
        const nextGudang = curGudang - deductGudang;
        const stockAfter = nextDisplay + nextGudang;
        const stockSource: StockSource = deductDisplay > 0 ? 'display' : 'gudang';

        const hargaJual = Number(live.hargaJual || 0);
        const hargaBeli = Number(live.hargaBeli || 0);
        const total = qty * hargaJual;
        const profit = qty * (hargaJual - hargaBeli);
        const unit = (live.unit || 'pcs').slice(0, 30);
        const productName = (live.name || 'Produk').slice(0, 150);
        const barcode = (live.barcode || '').slice(0, 64);

        const saleId = makeSafeDocId('sls');
        const mutationId = makeSafeDocId('mut');

        tx.set(doc(db, 'sales', saleId), {
          productId,
          productName,
          barcode,
          qty,
          stockSource,
          hargaJual,
          hargaBeli,
          total,
          profit,
          note: cleanNote,
          cashierName,
          saleDate,
          saleTime,
          inputDate: today,
          isBackdated,
          stockBefore,
          stockAfter,
          stockShortfall: 0,
          paymentMethod,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.update(doc(db, 'products', productId), {
          stokDisplay: nextDisplay,
          stokGudang: nextGudang,
          updatedAt: serverTimestamp(),
        });

        const mutNoteParts = [
          isBackdated ? `Penjualan susulan tgl ${saleDate}` : `Penjualan tgl ${saleDate}`,
          paymentLabel,
          userNote,
        ].filter(Boolean);

        tx.set(doc(db, 'stockMutations', mutationId), {
          receiptDate: saleDate,
          saleDate,
          saleTime,
          saleId,
          stockSource,
          isBackdated,
          stockShortfall: 0,
          note: mutNoteParts.join(' · ').slice(0, 250),
          productId,
          productName,
          barcode,
          unit,
          type: 'sale',
          qtyChange: -qty,
          qtyAbs: qty,
          stockBefore,
          stockAfter,
          receiptId: saleId,
          receiptNumber: isBackdated ? 'PENJUALAN-SUSULAN' : 'PENJUALAN',
          supplierName: `Kasir (${paymentLabel})`,
          createdByName: cashierName,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('tidak cukup') ||
        error.message.includes('masa depan') ||
        error.message.includes('tidak ditemukan') ||
        error.message.includes('kosong') ||
        error.message.includes('tidak valid'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'sales/cart');
  }
}

export async function deleteSale(saleId: string): Promise<void> {
  const path = `sales/${saleId}`;
  try {
    await deleteDoc(doc(db, 'sales', saleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addStoreMember(
  adminUser: User,
  memberUid: string,
  label: string
): Promise<void> {
  const cleanUid = memberUid.trim();
  const path = `storeMembers/${cleanUid}`;
  try {
    await setDoc(doc(db, 'storeMembers', cleanUid), {
      uid: cleanUid,
      label: label.trim().slice(0, 100) || 'Petugas Toko',
      addedBy: adminUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
