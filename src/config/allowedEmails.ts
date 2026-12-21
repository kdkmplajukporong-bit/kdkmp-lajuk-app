/**
 * Daftar email yang diizinkan mengakses aplikasi KDKMP LAJUK.
 * Tambahkan email pengurus di bawah ini.
 */
export const ALLOWED_EMAILS: string[] = [
  'pradanaical@gmail.com',
  'kdkmplajukporong@gmail.com',
];

export const isEmailAllowed = (email: string | null | undefined): boolean => {
  if (!email) return false;
  return ALLOWED_EMAILS.map(e => e.toLowerCase().trim()).includes(email.toLowerCase().trim());
};

export const UNAUTHORIZED_EMAIL_MESSAGE = 'Akses Ditolak: Email Anda tidak terdaftar sebagai pengurus KDKMP LAJUK. Silakan hubungi Admin.';
