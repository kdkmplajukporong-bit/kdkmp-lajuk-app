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
  isImageMime,
  PreparedAttachment,
  splitDataUrlIntoChunks,
} from '../lib/attachmentUtils';
import { computeDiffStatus, DailySalesSummary } from '../lib/cashClosingUtils';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { formatDateTime, getLocalDateInput, makeSafeDocId } from '../lib/formatters';
import {
  CashClosing,
  CashClosingAttachment,
  CashClosingExpense,
  CashClosingShift,
  STORE_ID,
} from '../types';

export const AGRINAS_PROOF_PREFIX = 'BUKTI-AGRINAS_';
export const MAX_AGRINAS_PROOFS = 3;

export function isAgrinasProofAttachment(name: string): boolean {
  return (name || '').startsWith(AGRINAS_PROOF_PREFIX);
}

export function getDisplayAttachmentName(name: string): string {
  return isAgrinasProofAttachment(name)
    ? name.slice(AGRINAS_PROOF_PREFIX.length)
    : name;
}

export interface ExpenseLineInput {
  description: string;
  amount: number;
}

export interface CreateCashClosingInput {
  closingDate: string; // YYYY-MM-DD
  shift: CashClosingShift;
  guardName: string;
  openingCash: number;
  summary: DailySalesSummary;
  expenses: ExpenseLineInput[];
  actualCash: number;
  note: string;
  attachments: PreparedAttachment[];
  agrinasAmount?: number;
  agrinasTransferDate?: string; // YYYY-MM-DD
  agrinasTransferTime?: string; // HH:mm
  agrinasRefNote?: string;
  agrinasProofs?: PreparedAttachment[];
}

export function subscribeCashClosings(
  user: User,
  isStoreAuthorized: boolean,
  onData: (items: CashClosing[]) => void,
  onError: (err: Error) => void
) {
  const colRef = collection(db, 'cashClosings');
  const q = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(200))
    : query(colRef, where('ownerId', '==', user.uid), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CashClosing[] = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CashClosing, 'id'>),
      }));
      list.sort((a, b) => {
        const cmp = b.closingDate.localeCompare(a.closingDate);
        if (cmp !== 0) return cmp;
        return (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'cashClosings');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function fetchCashClosingDetails(
  user: User,
  isStoreAuthorized: boolean,
  closingId: string
): Promise<{
  expenses: CashClosingExpense[];
  attachments: CashClosingAttachment[];
}> {
  const expensesPath = `cashClosings/${closingId}/expenses`;
  const attsPath = `cashClosings/${closingId}/attachments`;

  try {
    const expQ = isStoreAuthorized
      ? query(collection(db, expensesPath), where('storeId', '==', STORE_ID), limit(200))
      : query(collection(db, expensesPath), where('ownerId', '==', user.uid), limit(200));
    const attQ = isStoreAuthorized
      ? query(collection(db, attsPath), where('storeId', '==', STORE_ID), limit(15))
      : query(collection(db, attsPath), where('ownerId', '==', user.uid), limit(15));

    const [expSnap, attSnap] = await Promise.all([getDocs(expQ), getDocs(attQ)]);

    const expenses: CashClosingExpense[] = expSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CashClosingExpense, 'id'>),
    }));
    expenses.sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));

    const attachments: CashClosingAttachment[] = attSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CashClosingAttachment, 'id'>),
    }));
    attachments.sort((a, b) => a.name.localeCompare(b.name, 'id'));

    return { expenses, attachments };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, expensesPath);
  }
}

export async function fetchCashClosingAttachmentDataUrl(
  user: User,
  isStoreAuthorized: boolean,
  closingId: string,
  attachmentId: string
): Promise<string> {
  const chunksPath = `cashClosings/${closingId}/attachments/${attachmentId}/chunks`;
  try {
    const q = isStoreAuthorized
      ? query(collection(db, chunksPath), where('storeId', '==', STORE_ID), limit(20))
      : query(collection(db, chunksPath), where('ownerId', '==', user.uid), limit(20));

    const snap = await getDocs(q);
    const chunks = snap.docs
      .map((d) => d.data() as { index: number; data: string })
      .sort((a, b) => a.index - b.index);

    if (chunks.length === 0) {
      throw new Error('Foto struk tidak ditemukan.');
    }
    return chunks.map((c) => c.data).join('');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }
}

export async function createCashClosing(
  user: User,
  isStoreAuthorized: boolean,
  input: CreateCashClosingInput
): Promise<{ closingId: string; attachmentFailed: boolean }> {
  const today = getLocalDateInput();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.closingDate)
    ? input.closingDate
    : today;

  if (safeDate > today) {
    throw new Error('Tanggal tutup kas tidak boleh memilih tanggal masa depan.');
  }

  const validPhotos = input.attachments.filter((a) => isImageMime(a.mimeType)).slice(0, 5);
  if (validPhotos.length === 0) {
    throw new Error('Upload minimal 1 foto struk kas harian sebelum menyimpan.');
  }

  // Server-side freshness check to prevent duplicate closingDate + shift
  const colRef = collection(db, 'cashClosings');
  const dupQ = isStoreAuthorized
    ? query(colRef, where('storeId', '==', STORE_ID), limit(200))
    : query(colRef, where('ownerId', '==', user.uid), limit(200));

  const existingSnap = await getDocs(dupQ);
  const duplicate = existingSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<CashClosing, 'id'>) }))
    .find(
      (c) =>
        c.status === 'active' &&
        c.closingDate === safeDate &&
        c.shift === input.shift
    );

  if (duplicate) {
    throw new Error(
      `Kas tanggal ini shift ini sudah ditutup oleh ${duplicate.cashierName} pada ${formatDateTime(duplicate.createdAt)}.`
    );
  }

  const cleanExpenses = input.expenses
    .map((e) => ({
      description: e.description.trim().slice(0, 150),
      amount: Math.min(10000000000, Math.max(0, Number(e.amount) || 0)),
    }))
    .filter((e) => e.description.length > 0 && e.amount > 0)
    .slice(0, 100);

  const totalExpense = cleanExpenses.reduce((sum, e) => sum + e.amount, 0);
  const openingCash = Math.min(10000000000, Math.max(0, Number(input.openingCash) || 0));
  const actualCash = Math.min(100000000000, Math.max(0, Number(input.actualCash) || 0));
  const expectedCash = openingCash + input.summary.totalTunai - totalExpense;
  const difference = actualCash - expectedCash;
  const diffStatus = computeDiffStatus(difference);
  const cleanNote = input.note.trim().slice(0, 500);

  if (diffStatus !== 'pas' && cleanNote.length === 0) {
    throw new Error('Catatan kasir wajib diisi karena terdapat selisih kurang / lebih.');
  }

  const cashierName = (
    user.displayName ||
    user.email?.split('@')[0] ||
    'Petugas'
  ).slice(0, 100);
  const guardName = input.guardName.trim().slice(0, 100);
  const closingId = makeSafeDocId('kas');
  const closingRef = doc(db, 'cashClosings', closingId);

  const totalOmzet = Math.max(0, Number(input.summary.totalOmzet) || 0);
  const agrinasAmount =
    input.agrinasAmount !== undefined && Number.isFinite(Number(input.agrinasAmount))
      ? Math.min(100000000000, Math.max(0, Number(input.agrinasAmount)))
      : totalOmzet;
  const agrinasTransferDate =
    input.agrinasTransferDate && /^\d{4}-\d{2}-\d{2}$/.test(input.agrinasTransferDate)
      ? input.agrinasTransferDate
      : safeDate;
  const agrinasTransferTime =
    input.agrinasTransferTime && /^\d{2}:\d{2}$/.test(input.agrinasTransferTime)
      ? input.agrinasTransferTime
      : '';
  const agrinasRefNote = (input.agrinasRefNote || '').trim().slice(0, 250);
  const validAgrinasProofs = (input.agrinasProofs || [])
    .filter((a) => isImageMime(a.mimeType))
    .slice(0, MAX_AGRINAS_PROOFS);

  try {
    const batch = writeBatch(db);
    batch.set(closingRef, {
      closingDate: safeDate,
      inputDate: today,
      isBackdated: safeDate < today,
      shift: input.shift,
      cashierName,
      guardName,
      openingCash,
      totalOmzet,
      totalTunai: Math.max(0, Number(input.summary.totalTunai) || 0),
      totalQris: Math.max(0, Number(input.summary.totalQris) || 0),
      totalTransfer: Math.max(0, Number(input.summary.totalTransfer) || 0),
      totalPiutang: Math.max(0, Number(input.summary.totalPiutang) || 0),
      transactionCount: Math.max(0, Math.round(input.summary.transactionCount || 0)),
      totalExpense,
      expenseCount: cleanExpenses.length,
      expectedCash,
      actualCash,
      difference,
      diffStatus,
      attachmentCount: validPhotos.length,
      note: cleanNote,
      agrinasAmount,
      agrinasTransferDate,
      agrinasTransferTime,
      agrinasRefNote,
      agrinasProofCount: validAgrinasProofs.length,
      status: 'active',
      createdByName: cashierName,
      storeId: STORE_ID,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const exp of cleanExpenses) {
      const expId = makeSafeDocId('exp');
      batch.set(doc(db, `cashClosings/${closingId}/expenses`, expId), {
        closingId,
        description: exp.description,
        amount: exp.amount,
        storeId: STORE_ID,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cashClosings/${closingId}`);
  }

  // Upload compressed photo chunks in subcollection (struk kas + bukti transfer Agrinas)
  const uploadQueue: Array<{ att: PreparedAttachment; storedName: string }> = [
    ...validPhotos.map((att) => ({ att, storedName: att.name.slice(0, 180) })),
    ...validAgrinasProofs.map((att) => ({
      att,
      storedName: `${AGRINAS_PROOF_PREFIX}${att.name}`.slice(0, 180),
    })),
  ];

  let attachmentFailed = false;
  for (const { att, storedName } of uploadQueue) {
    const attId = makeSafeDocId('att');
    const chunks = splitDataUrlIntoChunks(att.dataUrl).slice(0, 12);
    try {
      const attBatch = writeBatch(db);
      attBatch.set(doc(db, `cashClosings/${closingId}/attachments`, attId), {
        closingId,
        name: storedName,
        mimeType: att.mimeType.slice(0, 100),
        size: Math.min(5000000, Math.max(1, Math.round(att.size))),
        chunkCount: chunks.length,
        storeId: STORE_ID,
        ownerId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      chunks.forEach((chunkData, idx) => {
        const chunkId = `chk_${String(idx).padStart(2, '0')}`;
        attBatch.set(
          doc(db, `cashClosings/${closingId}/attachments/${attId}/chunks`, chunkId),
          {
            index: idx,
            data: chunkData,
            storeId: STORE_ID,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
          }
        );
      });
      await attBatch.commit();
    } catch {
      attachmentFailed = true;
    }
  }

  return { closingId, attachmentFailed };
}

export async function cancelCashClosing(
  adminUser: User,
  closingId: string,
  reason: string
): Promise<void> {
  const closingRef = doc(db, 'cashClosings', closingId);
  const cancelledByName = (
    adminUser.displayName ||
    adminUser.email?.split('@')[0] ||
    'Admin'
  ).slice(0, 100);
  const cancelReason = reason.trim().slice(0, 250);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(closingRef);
      if (!snap.exists()) {
        throw new Error('Data tutup kas tidak ditemukan.');
      }
      const data = snap.data() as Omit<CashClosing, 'id'>;
      if (data.status !== 'active') {
        throw new Error('Tutup kas ini sudah dibatalkan sebelumnya.');
      }

      tx.update(closingRef, {
        status: 'cancelled',
        cancelledByName,
        cancelReason,
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('tidak ditemukan') || error.message.includes('sudah dibatalkan'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `cashClosings/${closingId}`);
  }
}
