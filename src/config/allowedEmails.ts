/**
 * Daftar email yang diizinkan (whitelist) untuk mengakses aplikasi KDKMP GLAGAHARUM.
 *
 * Cara menambah email kasir / petugas baru:
 * 1. Tambahkan alamat email di dalam array ALLOWED_EMAILS di bawah ini.
 * 2. Pisahkan setiap email dengan tanda koma (,).
 * 3. Contoh:
 *    export const ALLOWED_EMAILS: string[] = [
 *      'pradanaical@gmail.com',
 *      'kasir1@gmail.com',
 *      'kasir.glagaharum@gmail.com',
 *    ];
 */
export const ALLOWED_EMAILS: string[] = [
  'pradanaical@gmail.com',
  // Tambahkan email kasir di bawah baris ini:
];

export const UNAUTHORIZED_EMAIL_MESSAGE =
  'Maaf, email ini tidak diizinkan masuk. Hubungi pengurus KDKMP Glagaharum.';

export function isEmailAllowed(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ALLOWED_EMAILS.some(
    (allowed) => allowed.trim().toLowerCase() === normalized
  );
}
