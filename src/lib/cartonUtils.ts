export type PriceInputMode = 'carton' | 'pcs';

export interface CartonCalcInput {
  cartonCount: number;
  pcsPerCarton: number;
  loosePcs: number;
  priceInputMode: PriceInputMode;
  priceValue: number;
}

export interface CartonCalcResult {
  cartonCount: number;
  pcsPerCarton: number;
  loosePcs: number;
  totalPcs: number;
  hargaPerKarton: number;
  hargaPerPcs: number;
  subtotal: number;
}

const LAST_PCS_STORAGE_KEY = 'kdkmp_last_pcs_per_carton';

function roundMoney(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

export function parseNonNegativeInt(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const num = parseInt(cleaned, 10);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(10000000, num);
}

export function calculateCartonTotals(input: CartonCalcInput): CartonCalcResult {
  const cartonCount = Math.max(0, Math.round(input.cartonCount || 0));
  const pcsPerCarton = Math.max(0, Math.round(input.pcsPerCarton || 0));
  const loosePcs = Math.max(0, Math.round(input.loosePcs || 0));
  const totalPcs = cartonCount * pcsPerCarton + loosePcs;
  const safePrice = Number.isFinite(input.priceValue) ? Math.max(0, input.priceValue) : 0;

  let hargaPerKarton = 0;
  let hargaPerPcs = 0;
  let subtotal = 0;

  if (input.priceInputMode === 'carton') {
    hargaPerKarton = roundMoney(safePrice);
    hargaPerPcs = pcsPerCarton > 0 ? roundMoney(hargaPerKarton / pcsPerCarton) : 0;
    subtotal = roundMoney(cartonCount * hargaPerKarton + loosePcs * hargaPerPcs);
  } else {
    hargaPerPcs = roundMoney(safePrice);
    hargaPerKarton = pcsPerCarton > 0 ? roundMoney(hargaPerPcs * pcsPerCarton) : 0;
    subtotal = roundMoney(totalPcs * hargaPerPcs);
  }

  return {
    cartonCount,
    pcsPerCarton,
    loosePcs,
    totalPcs,
    hargaPerKarton,
    hargaPerPcs,
    subtotal,
  };
}

export function formatCartonFormula(
  cartonCount: number,
  pcsPerCarton: number,
  loosePcs: number,
  totalPcs: number,
  unit = 'pcs'
): string {
  const safeUnit = (unit || 'pcs').trim() || 'pcs';
  const c = Math.max(0, Math.round(cartonCount || 0));
  const p = Math.max(0, Math.round(pcsPerCarton || 0));
  const l = Math.max(0, Math.round(loosePcs || 0));
  const t = Math.max(0, Math.round(totalPcs || 0));

  if (c > 0 && l > 0) {
    return `${c} karton x ${p} ${safeUnit} + ${l} = ${t} ${safeUnit}`;
  }
  if (c > 0) {
    return `${c} karton x ${p} ${safeUnit} = ${t} ${safeUnit}`;
  }
  if (l > 0) {
    return `${l} ${safeUnit} lepas = ${t} ${safeUnit}`;
  }
  return `0 ${safeUnit}`;
}

export function formatCartonItemHeadline(
  productName: string,
  cartonCount: number | undefined,
  pcsPerCarton: number | undefined,
  loosePcs: number | undefined,
  totalPcs: number,
  unit = 'pcs'
): string {
  const safeUnit = (unit || 'pcs').trim() || 'pcs';
  const c = Math.max(0, Math.round(Number(cartonCount || 0)));
  const p = Math.max(0, Math.round(Number(pcsPerCarton || 0)));
  const l = Math.max(0, Math.round(Number(loosePcs || 0)));

  if (c > 0 && p > 0) {
    return `${productName} - ${formatCartonFormula(c, p, l, totalPcs, safeUnit)}`;
  }
  return `${productName} - ${totalPcs} ${safeUnit}`;
}

export function formatReceiptMutationNote(params: {
  totalPcs: number;
  cartonCount: number;
  pcsPerCarton: number;
  loosePcs: number;
  supplierName: string;
  receiptDate: string;
  unit?: string;
}): string {
  const safeUnit = (params.unit || 'pcs').trim() || 'pcs';
  const c = Math.max(0, Math.round(params.cartonCount || 0));
  const p = Math.max(0, Math.round(params.pcsPerCarton || 0));
  const l = Math.max(0, Math.round(params.loosePcs || 0));
  const t = Math.max(0, Math.round(params.totalPcs || 0));

  let detail = '';
  if (c > 0 && p > 0 && l > 0) {
    detail = ` (${c} karton x ${p} + ${l})`;
  } else if (c > 0 && p > 0) {
    detail = ` (${c} karton x ${p})`;
  } else if (l > 0) {
    detail = ` (eceran)`;
  }

  return `Masuk ${t} ${safeUnit}${detail} dari ${params.supplierName.trim()} tanggal ${params.receiptDate}`.slice(
    0,
    250
  );
}

export function formatCancelMutationNote(params: {
  totalPcs: number;
  cartonCount?: number;
  pcsPerCarton?: number;
  loosePcs?: number;
  supplierName: string;
  receiptDate: string;
  unit?: string;
}): string {
  const safeUnit = (params.unit || 'pcs').trim() || 'pcs';
  const c = Math.max(0, Math.round(Number(params.cartonCount || 0)));
  const p = Math.max(0, Math.round(Number(params.pcsPerCarton || 0)));
  const l = Math.max(0, Math.round(Number(params.loosePcs || 0)));
  const t = Math.max(0, Math.round(params.totalPcs || 0));

  let detail = '';
  if (c > 0 && p > 0 && l > 0) {
    detail = ` (${c} karton x ${p} + ${l})`;
  } else if (c > 0 && p > 0) {
    detail = ` (${c} karton x ${p})`;
  }

  return `Batal masuk ${t} ${safeUnit}${detail} dari ${params.supplierName.trim()} tanggal ${params.receiptDate}`.slice(
    0,
    250
  );
}

function readCartonCache(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(LAST_PCS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export function getRememberedPcsPerCarton(
  productId: string,
  productIsiPerKarton?: number
): number {
  const fromProduct = Math.max(0, Math.round(Number(productIsiPerKarton || 0)));
  const cache = readCartonCache();
  const fromCache = Math.max(0, Math.round(Number(cache[productId] || 0)));
  // Prefer saved product isiPerKarton when > 1 (synced across phones), otherwise local cache
  if (fromProduct > 1) return fromProduct;
  if (fromCache > 0) return fromCache;
  if (fromProduct > 0) return fromProduct;
  return 0;
}

export function rememberPcsPerCarton(productId: string, pcsPerCarton: number): void {
  const safe = Math.max(0, Math.round(pcsPerCarton || 0));
  if (!productId || safe < 1) return;
  try {
    const cache = readCartonCache();
    cache[productId] = safe;
    window.localStorage.setItem(LAST_PCS_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}
