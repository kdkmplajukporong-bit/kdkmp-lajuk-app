export const MAX_ATTACHMENTS = 5;
export const MAX_PDF_BYTES = 3 * 1024 * 1024; // 3 MB per PDF
export const MAX_IMAGE_INPUT_BYTES = 12 * 1024 * 1024; // 12 MB raw camera photo before compression
export const CHUNK_SIZE = 650000; // <= 750k chars to keep Firestore docs comfortably under 1 MB

export interface PreparedAttachment {
  localId: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isImageMime(mimeType: string): boolean {
  return mimeType.toLowerCase().startsWith('image/');
}

export function isPdfMime(mimeType: string, name = ''): boolean {
  return (
    mimeType.toLowerCase() === 'application/pdf' ||
    name.toLowerCase().endsWith('.pdf')
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

function compressImageFile(file: File, maxDimension = 1440, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Browser tidak mendukung kompresi gambar.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const result = canvas.toDataURL('image/jpeg', quality);
      resolve(result);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('File gambar tidak valid atau rusak.'));
    };
    img.src = objectUrl;
  });
}

export async function prepareAttachmentFile(file: File): Promise<PreparedAttachment> {
  const safeName = (file.name || 'dokumen').replace(/[^\w.\-\s()]/g, '_').slice(0, 180);

  if (isImageMime(file.type)) {
    if (file.size > MAX_IMAGE_INPUT_BYTES) {
      throw new Error(`Ukuran foto "${safeName}" terlalu besar (maks 12 MB).`);
    }
    const compressedUrl = await compressImageFile(file, 1440, 0.78);
    const approxBytes = Math.round((compressedUrl.length * 3) / 4);
    return {
      localId: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: safeName.toLowerCase().endsWith('.jpg') || safeName.toLowerCase().endsWith('.jpeg')
        ? safeName
        : `${safeName.replace(/\.[^.]+$/, '')}.jpg`,
      mimeType: 'image/jpeg',
      size: approxBytes,
      dataUrl: compressedUrl,
    };
  }

  if (isPdfMime(file.type, file.name)) {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`Ukuran PDF "${safeName}" melebihi batas 3 MB.`);
    }
    const dataUrl = await readFileAsDataUrl(file);
    return {
      localId: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name: safeName,
      mimeType: 'application/pdf',
      size: file.size,
      dataUrl,
    };
  }

  throw new Error(`Format file "${safeName}" tidak didukung. Gunakan foto (JPG/PNG) atau PDF.`);
}

export function splitDataUrlIntoChunks(dataUrl: string): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < dataUrl.length; i += CHUNK_SIZE) {
    chunks.push(dataUrl.slice(i, i + CHUNK_SIZE));
  }
  return chunks;
}

export async function compressProductPhoto(file: File): Promise<string> {
  if (!isImageMime(file.type)) {
    throw new Error('Format foto produk tidak didukung. Gunakan JPG, PNG, atau WebP.');
  }
  if (file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error('Ukuran foto terlalu besar (maks 12 MB).');
  }
  let dataUrl = await compressImageFile(file, 480, 0.72);
  if (dataUrl.length > 145000) {
    dataUrl = await compressImageFile(file, 360, 0.62);
  }
  if (dataUrl.length > 150000) {
    throw new Error('Ukuran foto setelah kompresi masih terlalu besar. Pilih foto lain.');
  }
  return dataUrl;
}

export function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateId(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}
