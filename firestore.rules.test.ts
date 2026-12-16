/**
 * Dirty Dozen Security Rules Test Suite for KDKMP GLAGAHARUM
 * Reference test suite matching security_spec.md invariants.
 * Run with @firebase/rules-unit-testing when Firebase Emulator is active.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated Product Read', collection: 'products', op: 'get', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified Email Spoof as Admin', collection: 'products', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Self-Assigned Admin Role on User Create', collection: 'users', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow Field Injection on Product', collection: 'products', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Identity Spoofing (ownerId mismatch) on Sale', collection: 'sales', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'Negative Stock Value Poisoning', collection: 'products', op: 'update', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'Oversized Document ID Poisoning', collection: 'products', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized Product Name Exhaustion', collection: 'products', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Orphaned Sale Write (missing productId)', collection: 'sales', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Backdated Timestamp Spoofing', collection: 'products', op: 'create', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'PII Cross-User Read on /users', collection: 'users', op: 'get', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Blanket List Query Without Owner Filter', collection: 'products', op: 'list', expect: 'PERMISSION_DENIED' },
];
