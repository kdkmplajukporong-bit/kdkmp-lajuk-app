import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  PreparedAttachment,
  splitDataUrlIntoChunks,
} from '../lib/attachmentUtils';
import {
  formatCancelMutationNote,
  formatCartonItemHeadline,
  formatReceiptMutationNote,
  PriceInputMode,
  rememberPcsPerCarton,
} from '../lib/cartonUtils';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { generateEan13Barcode, makeSafeDocId } from '../lib/formatters';
import {
  GoodsReceipt,
  GoodsReceiptAttachment,
  GoodsReceiptItem,
  StockMutation,
  STORE_ID,
} from '../types';

export interface ReceiptLineInput {
  mode: 'existing' | 'new';
  productId?: string;
  // Used for new product mode
  newName?: string;
  newCategory?: string;
  newUnit?: string;
  newHargaJual?: number;
  // Common fields
  unit: string;
  qty: number; // totalPcs
  hargaBeli: number; // hargaPerPcs
  // Carton breakdown fields
  cartonCount: number;
  pcsPerCarton: number;
  loosePcs: number;
  priceInputMode: PriceInputMode;
  hargaPerKarton: number;
  hargaPerPcs: number;
  subtotal: number;
}

export interface CreateGoodsReceiptInput {
  receiptDate: string; // YYYY-MM-DD
  supplierName: string;
  receiptNumber: string;
  note: string;
  lines: ReceiptLineInput[];
  attachments: PreparedAttachment[];
}

export function subscribeGoodsReceipts(
  user: User,
  isStoreAuthorized: boolean,
  onData: (items: GoodsReceipt[]) => void,
  onError: (err: Error) => void
) {
  const colRef = collection(db, 'goodsReceipts');
  const q = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(200))
    : query(colRef, where('ownerId', '==', user.uid), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: GoodsReceipt[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<GoodsReceipt, 'id'>),
      }));
      list.sort((a, b) => {
        const dateCmp = b.receiptDate.localeCompare(a.receiptDate);
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'goodsReceipts');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeStockMutations(
  user: User,
  isStoreAuthorized: boolean,
  onData: (items: StockMutation[]) => void,
  onError: (err: Error) => void
) {
  const colRef = collection(db, 'stockMutations');
  const q = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(100))
    : query(colRef, where('ownerId', '==', user.uid), limit(100));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StockMutation[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<StockMutation, 'id'>),
      }));
      list.sort((a, b) => {
        const ta = a.createdAt?.toMillis() ?? 0;
        const tb = b.createdAt?.toMillis() ?? 0;
        if (ta !== tb) return tb - ta;
        return (b.receiptDate || '').localeCompare(a.receiptDate || '');
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'stockMutations');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function fetchReceiptDetails(
  user: User,
  isStoreAuthorized: boolean,
  receiptId: string
): Promise<{
  items: GoodsReceiptItem[];
  attachments: GoodsReceiptAttachment[];
}> {
  const itemsPath = `goodsReceipts/${receiptId}/items`;
  const attsPath = `goodsReceipts/${receiptId}/attachments`;

  try {
    const itemsQ = isStoreAuthorized
      ? query(collection(db, itemsPath), where('storeId', '==', STORE_ID), limit(200))
      : query(collection(db, itemsPath), where('ownerId', '==', user.uid), limit(200));

    const attsQ = isStoreAuthorized
      ? query(collection(db, attsPath), where('storeId', '==', STORE_ID), limit(10))
      : query(collection(db, attsPath), where('ownerId', '==', user.uid), limit(10));

    const [itemsSnap, attsSnap] = await Promise.all([getDocs(itemsQ), getDocs(attsQ)]);

    const items: GoodsReceiptItem[] = itemsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GoodsReceiptItem, 'id'>),
    }));
    items.sort((a, b) => a.productName.localeCompare(b.productName, 'id'));

    const attachments: GoodsReceiptAttachment[] = attsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<GoodsReceiptAttachment, 'id'>),
    }));
    attachments.sort((a, b) => a.name.localeCompare(b.name, 'id'));

    return { items, attachments };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, itemsPath);
  }
}

export async function fetchAttachmentDataUrl(
  user: User,
  isStoreAuthorized: boolean,
  receiptId: string,
  attachmentId: string
): Promise<string> {
  const chunksPath = `goodsReceipts/${receiptId}/attachments/${attachmentId}/chunks`;
  try {
    const q = isStoreAuthorized
      ? query(collection(db, chunksPath), where('storeId', '==', STORE_ID), limit(20))
      : query(collection(db, chunksPath), where('ownerId', '==', user.uid), limit(20));

    const snap = await getDocs(q);
    const chunks = snap.docs
      .map((d) => d.data() as { index: number; data: string })
      .sort((a, b) => a.index - b.index);

    if (chunks.length === 0) {
      throw new Error('Isi dokumen tidak ditemukan.');
    }
    return chunks.map((c) => c.data).join('');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }
}

export async function createGoodsReceiptTransaction(
  user: User,
  input: CreateGoodsReceiptInput
): Promise<{ receiptId: string; attachmentFailed: boolean }> {
  const receiptId = makeSafeDocId('rcv');
  const receiptRef = doc(db, 'goodsReceipts', receiptId);
  const createdByName = (
    user.displayName ||
    user.email?.split('@')[0] ||
    'Petugas'
  ).slice(0, 100);

  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.receiptDate)
    ? input.receiptDate
    : new Date().toISOString().slice(0, 10);
  const safeSupplier = input.supplierName.trim().slice(0, 150);
  const safeNumber = input.receiptNumber.trim().slice(0, 100);
  const safeNote = input.note.trim().slice(0, 500);

  // Merge duplicate existing productIds so the transaction never writes the same doc twice
  const existingProductIds = Array.from(
    new Set(
      input.lines
        .filter((l) => l.mode === 'existing' && l.productId)
        .map((l) => l.productId as string)
    )
  );

  try {
    await runTransaction(db, async (tx) => {
      // 1. Read all referenced existing products FIRST (Firestore transaction rule)
      const productSnaps = new Map<
        string,
        {
          exists: boolean;
          name: string;
          barcode: string;
          category: string;
          unit: string;
          stokGudang: number;
          hargaBeli: number;
          isiPerKarton: number;
        }
      >();

      for (const pid of existingProductIds) {
        const snap = await tx.get(doc(db, 'products', pid));
        if (!snap.exists()) {
          throw new Error('Salah satu produk yang dipilih sudah tidak ditemukan di database.');
        }
        const d = snap.data();
        productSnaps.set(pid, {
          exists: true,
          name: String(d.name || '').slice(0, 150),
          barcode: String(d.barcode || '').slice(0, 64),
          category: String(d.category || 'Lain-lain').slice(0, 80),
          unit: String(d.unit || 'pcs').slice(0, 30),
          stokGudang: Math.max(0, Math.round(Number(d.stokGudang || 0))),
          hargaBeli: Math.max(0, Number(d.hargaBeli || 0)),
          isiPerKarton: Math.max(1, Math.round(Number(d.isiPerKarton || 1))),
        });
      }

      // 2. Compute running stock per existing product (in case user added same product on multiple rows)
      const runningStock = new Map<string, number>();
      const finalHargaBeli = new Map<string, number>();
      const finalIsiPerKarton = new Map<string, number>();
      for (const [pid, info] of productSnaps.entries()) {
        runningStock.set(pid, info.stokGudang);
        finalHargaBeli.set(pid, info.hargaBeli);
        finalIsiPerKarton.set(pid, info.isiPerKarton);
      }

      let totalQty = 0;
      let totalAmount = 0;

      const resolvedLines: Array<{
        productId: string;
        productName: string;
        barcode: string;
        category: string;
        unit: string;
        qty: number; // totalPcs
        hargaBeli: number; // hargaPerPcs
        subtotal: number;
        stockBefore: number;
        stockAfter: number;
        isNewProduct: boolean;
        newHargaJual?: number;
        cartonCount: number;
        pcsPerCarton: number;
        loosePcs: number;
        priceInputMode: PriceInputMode;
        hargaPerKarton: number;
        hargaPerPcs: number;
      }> = [];

      for (const line of input.lines) {
        const cartonCount = Math.min(1000000, Math.max(0, Math.round(Number(line.cartonCount) || 0)));
        const pcsPerCarton = Math.min(100000, Math.max(0, Math.round(Number(line.pcsPerCarton) || 0)));
        const loosePcs = Math.min(10000000, Math.max(0, Math.round(Number(line.loosePcs) || 0)));

        if (cartonCount > 0 && pcsPerCarton < 1) {
          throw new Error('Isi per karton wajib diisi lebih dari 0 jika Jumlah Karton > 0.');
        }

        const totalPcs = cartonCount * pcsPerCarton + loosePcs;
        if (totalPcs < 1) {
          throw new Error('Total pcs harus lebih dari 0 saat disimpan.');
        }

        const priceInputMode: PriceInputMode = line.priceInputMode === 'carton' ? 'carton' : 'pcs';
        const hargaPerKarton = Math.min(10000000000, Math.max(0, Number(line.hargaPerKarton) || 0));
        const hargaPerPcs = Math.min(1000000000, Math.max(0, Number(line.hargaPerPcs ?? line.hargaBeli) || 0));
        const subtotal = Math.min(
          100000000000,
          Math.max(
            0,
            Math.round(
              (priceInputMode === 'carton'
                ? cartonCount * hargaPerKarton + loosePcs * hargaPerPcs
                : totalPcs * hargaPerPcs) * 100
            ) / 100
          )
        );

        totalQty += totalPcs;
        totalAmount += subtotal;

        if (line.mode === 'existing' && line.productId) {
          const info = productSnaps.get(line.productId)!;
          const before = runningStock.get(line.productId)!;
          const after = before + totalPcs;
          runningStock.set(line.productId, after);
          finalHargaBeli.set(line.productId, hargaPerPcs);
          if (pcsPerCarton > 0) {
            finalIsiPerKarton.set(line.productId, pcsPerCarton);
          }

          resolvedLines.push({
            productId: line.productId,
            productName: info.name,
            barcode: info.barcode,
            category: info.category,
            unit: (line.unit || info.unit || 'pcs').trim().slice(0, 30),
            qty: totalPcs,
            hargaBeli: hargaPerPcs,
            subtotal,
            stockBefore: before,
            stockAfter: after,
            isNewProduct: false,
            cartonCount,
            pcsPerCarton,
            loosePcs,
            priceInputMode,
            hargaPerKarton,
            hargaPerPcs,
          });
        } else {
          const newProdId = makeSafeDocId('prd');
          const newName = (line.newName || '').trim().slice(0, 150);
          if (!newName) {
            throw new Error('Nama produk baru wajib diisi.');
          }
          const newCategory = (line.newCategory || 'Lain-lain').trim().slice(0, 80);
          const newUnit = (line.newUnit || line.unit || 'pcs').trim().slice(0, 30) || 'pcs';
          const newHargaJual = Math.min(
            1000000000,
            Math.max(0, Number(line.newHargaJual) || 0)
          );
          const newBarcode = generateEan13Barcode();

          resolvedLines.push({
            productId: newProdId,
            productName: newName,
            barcode: newBarcode,
            category: newCategory,
            unit: newUnit,
            qty: totalPcs,
            hargaBeli: hargaPerPcs,
            subtotal,
            stockBefore: 0,
            stockAfter: totalPcs,
            isNewProduct: true,
            newHargaJual,
            cartonCount,
            pcsPerCarton,
            loosePcs,
            priceInputMode,
            hargaPerKarton,
            hargaPerPcs,
          });
        }
      }

      const itemsSummary = resolvedLines
        .map((rl) =>
          formatCartonItemHeadline(
            rl.productName,
            rl.cartonCount,
            rl.pcsPerCarton,
            rl.loosePcs,
            rl.qty,
            rl.unit
          )
        )
        .join(' · ')
        .slice(0, 500);

      // 3. Write receipt header FIRST
      tx.set(receiptRef, {
        receiptDate: safeDate,
        supplierName: safeSupplier,
        receiptNumber: safeNumber,
        note: safeNote,
        itemCount: resolvedLines.length,
        totalQty,
        totalAmount,
        attachmentCount: input.attachments.length,
        itemsSummary,
        status: 'active',
        createdByName,
        storeId: STORE_ID,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 4. Create new products (remember isiPerKarton)
      for (const rl of resolvedLines) {
        if (rl.isNewProduct) {
          tx.set(doc(db, 'products', rl.productId), {
            name: rl.productName,
            barcode: rl.barcode,
            category: rl.category,
            unit: rl.unit,
            isiPerKarton: rl.pcsPerCarton > 0 ? rl.pcsPerCarton : 1,
            stokGudang: rl.stockAfter,
            stokDisplay: 0,
            minStok: 5,
            hargaBeli: rl.hargaBeli,
            hargaJual: rl.newHargaJual ?? 0,
            storeId: STORE_ID,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      // 5. Update existing products (stokGudang += totalPcs, latest hargaBeli per pcs, latest isiPerKarton)
      for (const pid of existingProductIds) {
        const prevInfo = productSnaps.get(pid)!;
        const nextIsi = finalIsiPerKarton.get(pid)!;
        if (nextIsi !== prevInfo.isiPerKarton) {
          tx.update(doc(db, 'products', pid), {
            stokGudang: runningStock.get(pid)!,
            hargaBeli: finalHargaBeli.get(pid)!,
            isiPerKarton: nextIsi,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(doc(db, 'products', pid), {
            stokGudang: runningStock.get(pid)!,
            hargaBeli: finalHargaBeli.get(pid)!,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // 6. Write line items + stock mutations audit ledger
      for (const rl of resolvedLines) {
        const itemId = makeSafeDocId('rci');
        tx.set(doc(db, 'goodsReceipts', receiptId, 'items', itemId), {
          receiptId,
          productId: rl.productId,
          productName: rl.productName,
          barcode: rl.barcode,
          category: rl.category,
          unit: rl.unit,
          qty: rl.qty,
          hargaBeli: rl.hargaBeli,
          subtotal: rl.subtotal,
          stockBefore: rl.stockBefore,
          stockAfter: rl.stockAfter,
          isNewProduct: rl.isNewProduct,
          cartonCount: rl.cartonCount,
          pcsPerCarton: rl.pcsPerCarton,
          loosePcs: rl.loosePcs,
          totalPcs: rl.qty,
          priceInputMode: rl.priceInputMode,
          hargaPerKarton: rl.hargaPerKarton,
          hargaPerPcs: rl.hargaPerPcs,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const mutId = makeSafeDocId('mut');
        const mutationNote = formatReceiptMutationNote({
          totalPcs: rl.qty,
          cartonCount: rl.cartonCount,
          pcsPerCarton: rl.pcsPerCarton,
          loosePcs: rl.loosePcs,
          supplierName: safeSupplier,
          receiptDate: safeDate,
          unit: rl.unit,
        });

        tx.set(doc(db, 'stockMutations', mutId), {
          receiptDate: safeDate,
          productId: rl.productId,
          productName: rl.productName,
          barcode: rl.barcode,
          unit: rl.unit,
          type: 'receipt',
          qtyChange: rl.qty,
          qtyAbs: rl.qty,
          stockBefore: rl.stockBefore,
          stockAfter: rl.stockAfter,
          receiptId,
          receiptNumber: safeNumber,
          supplierName: safeSupplier,
          createdByName,
          note: mutationNote,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Save remembered isiPerKarton in localStorage for instant prefill on next receipt
    for (const line of input.lines) {
      if (line.mode === 'existing' && line.productId && line.pcsPerCarton > 0) {
        rememberPcsPerCarton(line.productId, line.pcsPerCarton);
      }
    }
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `goodsReceipts/${receiptId}`);
  }

  // 7. Save attachments in Firestore subcollection chunks (each doc well under 1 MB)
  let attachmentFailed = false;
  if (input.attachments.length > 0) {
    for (const att of input.attachments) {
      try {
        const chunks = splitDataUrlIntoChunks(att.dataUrl);
        if (chunks.length > 12) {
          attachmentFailed = true;
          continue;
        }
        const attId = makeSafeDocId('att');
        const batch = writeBatch(db);
        batch.set(doc(db, 'goodsReceipts', receiptId, 'attachments', attId), {
          receiptId,
          name: att.name.slice(0, 180),
          mimeType: att.mimeType.slice(0, 100),
          size: Math.max(1, Math.round(att.size)),
          chunkCount: chunks.length,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        chunks.forEach((chunkData, idx) => {
          const chunkId = `chunk_${String(idx).padStart(3, '0')}`;
          batch.set(
            doc(db, 'goodsReceipts', receiptId, 'attachments', attId, 'chunks', chunkId),
            {
              index: idx,
              data: chunkData,
              storeId: STORE_ID,
              ownerId: user.uid,
              createdAt: serverTimestamp(),
            }
          );
        });
        await batch.commit();
      } catch (err) {
        console.error('Gagal menyimpan lampiran:', err);
        attachmentFailed = true;
      }
    }
  }

  return { receiptId, attachmentFailed };
}

export async function cancelGoodsReceiptTransaction(
  user: User,
  receipt: GoodsReceipt,
  items: GoodsReceiptItem[],
  reason: string
): Promise<void> {
  const cancelledByName = (
    user.displayName ||
    user.email?.split('@')[0] ||
    'Admin'
  ).slice(0, 100);
  const safeReason = reason.trim().slice(0, 250);

  const uniqueProductIds = Array.from(new Set(items.map((i) => i.productId)));

  try {
    await runTransaction(db, async (tx) => {
      const receiptRef = doc(db, 'goodsReceipts', receipt.id);
      const rSnap = await tx.get(receiptRef);
      if (!rSnap.exists()) {
        throw new Error('Data penerimaan tidak ditemukan.');
      }
      if (rSnap.data().status === 'cancelled') {
        throw new Error('Penerimaan ini sudah dibatalkan sebelumnya.');
      }

      // Read all affected products first
      const productStockMap = new Map<string, { exists: boolean; stokGudang: number; name: string }>();
      for (const pid of uniqueProductIds) {
        const pSnap = await tx.get(doc(db, 'products', pid));
        if (pSnap.exists()) {
          const d = pSnap.data();
          productStockMap.set(pid, {
            exists: true,
            stokGudang: Math.max(0, Math.round(Number(d.stokGudang || 0))),
            name: String(d.name || ''),
          });
        } else {
          productStockMap.set(pid, { exists: false, stokGudang: 0, name: '' });
        }
      }

      // Deduct qty for each item (track running stock in case of duplicate productId lines)
      const runningStock = new Map<string, number>();
      for (const [pid, info] of productStockMap.entries()) {
        runningStock.set(pid, info.stokGudang);
      }

      const reversals: Array<{
        item: GoodsReceiptItem;
        before: number;
        after: number;
        productExists: boolean;
      }> = [];

      for (const item of items) {
        const info = productStockMap.get(item.productId)!;
        if (!info.exists) {
          reversals.push({ item, before: 0, after: 0, productExists: false });
          continue;
        }
        const before = runningStock.get(item.productId)!;
        if (before < item.qty) {
          throw new Error(
            `Stok Gudang "${item.productName}" saat ini (${before} ${item.unit}) lebih kecil dari qty penerimaan (${item.qty} ${item.unit}). Sesuaikan stok dulu sebelum membatalkan.`
          );
        }
        const after = before - item.qty;
        runningStock.set(item.productId, after);
        reversals.push({ item, before, after, productExists: true });
      }

      // Update receipt status -> cancelled (do NOT delete)
      tx.update(receiptRef, {
        status: 'cancelled',
        cancelledByName,
        cancelReason: safeReason,
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Update products stock
      for (const pid of uniqueProductIds) {
        const info = productStockMap.get(pid)!;
        if (info.exists) {
          tx.update(doc(db, 'products', pid), {
            stokGudang: runningStock.get(pid)!,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Write reversal stock mutations
      for (const rev of reversals) {
        const mutId = makeSafeDocId('mut');
        const cancelNote = formatCancelMutationNote({
          totalPcs: rev.item.qty,
          cartonCount: rev.item.cartonCount,
          pcsPerCarton: rev.item.pcsPerCarton,
          loosePcs: rev.item.loosePcs,
          supplierName: receipt.supplierName,
          receiptDate: receipt.receiptDate,
          unit: rev.item.unit,
        });
        tx.set(doc(db, 'stockMutations', mutId), {
          receiptDate: receipt.receiptDate,
          productId: rev.item.productId,
          productName: rev.item.productName,
          barcode: rev.item.barcode,
          unit: rev.item.unit,
          type: 'receipt_cancel',
          qtyChange: -rev.item.qty,
          qtyAbs: rev.item.qty,
          stockBefore: rev.before,
          stockAfter: rev.after,
          receiptId: receipt.id,
          receiptNumber: receipt.receiptNumber,
          supplierName: receipt.supplierName,
          createdByName: cancelledByName,
          note: cancelNote,
          storeId: STORE_ID,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && !error.message.toLowerCase().includes('permission')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `goodsReceipts/${receipt.id}/cancel`);
  }
}
