import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { makeSafeDocId } from '../lib/formatters';
import { PreviewLog, STORE_ID } from '../types';

export const PREVIEW_NAME_KEY = 'kdkmp_preview_name';

export function getSavedPreviewName(): string {
  try {
    return (sessionStorage.getItem(PREVIEW_NAME_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function savePreviewName(name: string): void {
  try {
    sessionStorage.setItem(PREVIEW_NAME_KEY, name.trim().slice(0, 60));
  } catch {
    // Ignore storage errors
  }
}

export function clearPreviewName(): void {
  try {
    sessionStorage.removeItem(PREVIEW_NAME_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function recordPreviewLog(user: User, name: string): Promise<void> {
  const cleanName = name.trim().slice(0, 60);
  if (cleanName.length < 3) {
    throw new Error('Nama minimal 3 huruf.');
  }
  const logId = makeSafeDocId('prv');
  const path = `previewLogs/${logId}`;
  try {
    await setDoc(doc(db, 'previewLogs', logId), {
      uid: user.uid,
      name: cleanName,
      storeId: STORE_ID,
      enteredAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribePreviewLogs(
  onData: (items: PreviewLog[]) => void,
  onError: (err: Error) => void
) {
  const q = query(
    collection(db, 'previewLogs'),
    where('storeId', '==', STORE_ID),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: PreviewLog[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PreviewLog, 'id'>),
      }));
      list.sort((a, b) => {
        const ta = a.enteredAt?.toMillis() ?? 0;
        const tb = b.enteredAt?.toMillis() ?? 0;
        return tb - ta;
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'previewLogs');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function deletePreviewLog(logId: string): Promise<void> {
  const path = `previewLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'previewLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
