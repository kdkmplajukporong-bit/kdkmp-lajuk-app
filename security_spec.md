# Security Specification — KDKMP GLAGAHARUM

## 1. Data Invariants
1. **Identity Integrity**: Every document in `categories`, `products`, and `sales` MUST store `ownerId == request.auth.uid` on creation, and `ownerId` and `storeId` are immutable after creation.
2. **Email Verification**: All authenticated reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: User email addresses and account details in `/users/{userId}` are readable only by the owner (`request.auth.uid == userId`) or the bootstrapped verified admin (`pradanaical@gmail.com`).
4. **Privilege Escalation Prevention**: Users creating their own `/users/{userId}` profile cannot assign `role: 'admin'` (only `'staff'` is allowed on self-registration). Only the verified admin can modify `/storeMembers/{memberUid}` or change roles.
5. **Referential Integrity**: Every `/sales/{saleId}` document MUST reference an existing `/products/{productId}` document via `exists()`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` MUST equal `request.time` on creation; `createdAt` is immutable on update and `updatedAt == request.time` is enforced on every update.
7. **Strict Schema & Bounds**: Every string field has a bounded `.size()`, every numeric stock/price is bounded (`>= 0`, `isiPerKarton >= 1`, `qty >= 1`), and `keys().hasAll` + `keys().hasOnly` + `affectedKeys().hasOnly` block shadow fields.
8. **Secure List Queries**: Every `allow list` rule evaluates `resource.data.ownerId == request.auth.uid || (isStoreAuthorized() && resource.data.storeId == 'kdkmp-glagaharum')` with zero blanket `isSignedIn()` reads.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Product Read**: `getDoc('/products/p1')` with `auth == null` -> DENIED.
2. **Unverified Email Spoof**: `create('/products/p1', ...)` with `token.email == 'pradanaical@gmail.com'` and `token.email_verified == false` -> DENIED.
3. **Self-Assigned Admin Role**: `create('/users/u1', { uid: 'u1', email: 'u1@test.com', displayName: 'User', role: 'admin', ... })` -> DENIED.
4. **Shadow Field Injection on Product**: `create('/products/p1', { ...validProduct, isAdminApproved: true })` -> DENIED (`hasOnly` check).
5. **Identity Spoofing on Sale**: `create('/sales/s1', { ...validSale, ownerId: 'otherUid' })` -> DENIED (`ownerId == request.auth.uid` check).
6. **Negative Stock Poisoning**: `update('/products/p1', { stokGudang: -5, updatedAt: request.time })` -> DENIED (`stokGudang >= 0` check).
7. **Resource Exhaustion (Oversized ID)**: `create('/products/' + 'a'.repeat(300), validProduct)` -> DENIED (`isValidId` max 128).
8. **Resource Exhaustion (Oversized Name)**: `create('/products/p1', { ...validProduct, name: 'x'.repeat(500) })` -> DENIED (`name.size() <= 150`).
9. **Orphaned Sale Write**: `create('/sales/s1', { ...validSale, productId: 'nonexistent-prod' })` -> DENIED (`exists(...)` check).
10. **Backdated Timestamp Spoofing**: `create('/products/p1', { ...validProduct, createdAt: Timestamp(2020-01-01) })` -> DENIED (`createdAt == request.time`).
11. **PII Cross-User Read**: `get('/users/otherUserId')` as non-admin `'u1'` -> DENIED.
12. **Blanket List Query Scraping**: `getDocs(collection(db, 'products'))` without `where('ownerId', '==', uid)` as non-admin -> DENIED.
