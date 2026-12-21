import { getApps, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { AccountAccess } from '../types';

export const DEACTIVATED_ACCOUNT_MESSAGE =
  'Maaf, akun ini telah dinonaktifkan. Hubungi pengurus KDKMP Glagaharum.';

const SECONDARY_APP_NAME = 'kdkmp-account-creator';

function getSecondaryAuth() {
  const existingApp = getApps().find((a) => a.name === SECONDARY_APP_NAME);
  const secondaryApp = existingApp || initializeApp(firebaseConfig, SECONDARY_APP_NAME);
  return getAuth(secondaryApp);
}

export async function getMyAccountAccess(user: User): Promise<AccountAccess | null> {
  const path = `accountRoles/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'accountRoles', user.uid));
    if (!snap.exists()) return null;
    return snap.data() as AccountAccess;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export function subscribeMyAccountAccess(
  userId: string,
  onData: (access: AccountAccess | null) => void,
  onError?: (err: Error) => void
) {
  const ref = doc(db, 'accountRoles', userId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as AccountAccess);
    },
    (error) => {
      if (onError) {
        try {
          handleFirestoreError(error, OperationType.GET, `accountRoles/${userId}`);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    }
  );
}

export function subscribeAccountAccessList(
  onData: (items: AccountAccess[]) => void,
  onError: (err: Error) => void
) {
  const q = query(collection(db, 'accountRoles'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: AccountAccess[] = snap.docs.map(
        (d) => d.data() as AccountAccess
      );
      list.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.displayName.localeCompare(b.displayName, 'id');
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'accountRoles');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

async function syncStoreMembership(
  adminUser: User,
  uid: string,
  displayName: string,
  shouldBeStaffMember: boolean
): Promise<void> {
  const memberRef = doc(db, 'storeMembers', uid);
  if (shouldBeStaffMember) {
    const snap = await getDoc(memberRef);
    const label = (displayName.trim() || 'Kasir Toko').slice(0, 100);
    if (snap.exists()) {
      await updateDoc(memberRef, {
        label,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(memberRef, {
        uid,
        label,
        addedBy: adminUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    await deleteDoc(memberRef);
  }
}

export interface CreateManagedAccountInput {
  displayName: string;
  email: string;
  password: string;
  role: 'viewer' | 'staff';
  allowExport: boolean;
}

/**
 * Membuat akun Peninjau atau Kasir baru menggunakan instance Firebase Auth sekunder
 * agar sesi login Admin utama tetap aktif dan tidak ter-logout.
 */
export async function createManagedAccount(
  adminUser: User,
  input: CreateManagedAccountInput
): Promise<{ uid: string; verificationSent: boolean }> {
  const cleanName = input.displayName.trim().slice(0, 100);
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 150);
  const cleanPassword = input.password;

  if (!cleanName) throw new Error('Nama akun wajib diisi.');
  if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('Format email tidak valid.');
  if (cleanPassword.length < 6) throw new Error('Password minimal 6 karakter.');

  const secondaryAuth = getSecondaryAuth();
  let newUid = '';
  let verificationSent = false;

  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      cleanPassword
    );
    newUid = cred.user.uid;

    try {
      await updateProfile(cred.user, { displayName: cleanName });
    } catch {
      // Abaikan jika update displayName gagal di Auth
    }

    if (input.role === 'staff') {
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }
    }
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/email-already-in-use') {
      throw new Error('Email ini sudah terdaftar di Firebase Auth. Gunakan email lain.');
    }
    if (code === 'auth/invalid-email') {
      throw new Error('Format email tidak valid.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('Password terlalu lemah. Gunakan minimal 6 karakter.');
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Login Email/Password belum diaktifkan di Firebase Console > Authentication > Sign-in method.'
      );
    }
    throw err instanceof Error ? err : new Error('Gagal membuat akun baru.');
  } finally {
    try {
      await signOut(secondaryAuth);
    } catch {
      // Abaikan error signOut sekunder
    }
  }

  const roleRef = doc(db, 'accountRoles', newUid);
  try {
    await setDoc(roleRef, {
      uid: newUid,
      email: cleanEmail,
      displayName: cleanName,
      role: input.role,
      active: true,
      allowExport: input.role === 'staff' ? true : Boolean(input.allowExport),
      createdBy: adminUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.role === 'staff') {
      await syncStoreMembership(adminUser, newUid, cleanName, true);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `accountRoles/${newUid}`);
  }

  return { uid: newUid, verificationSent };
}

export async function updateManagedAccountRole(
  adminUser: User,
  account: AccountAccess,
  nextRole: 'viewer' | 'staff'
): Promise<void> {
  const path = `accountRoles/${account.uid}`;
  try {
    await updateDoc(doc(db, 'accountRoles', account.uid), {
      role: nextRole,
      allowExport: nextRole === 'staff' ? true : false,
      updatedAt: serverTimestamp(),
    });
    await syncStoreMembership(
      adminUser,
      account.uid,
      account.displayName,
      account.active && nextRole === 'staff'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateManagedAccountExport(
  uid: string,
  allowExport: boolean
): Promise<void> {
  const path = `accountRoles/${uid}`;
  try {
    await updateDoc(doc(db, 'accountRoles', uid), {
      allowExport: Boolean(allowExport),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setManagedAccountActive(
  adminUser: User,
  account: AccountAccess,
  active: boolean
): Promise<void> {
  const path = `accountRoles/${account.uid}`;
  try {
    await updateDoc(doc(db, 'accountRoles', account.uid), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
    await syncStoreMembership(
      adminUser,
      account.uid,
      account.displayName,
      Boolean(active) && account.role === 'staff'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteManagedAccount(uid: string): Promise<void> {
  const path = `accountRoles/${uid}`;
  try {
    await deleteDoc(doc(db, 'accountRoles', uid));
    await deleteDoc(doc(db, 'storeMembers', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
