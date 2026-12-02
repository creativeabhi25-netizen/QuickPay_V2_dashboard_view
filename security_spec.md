# Security Specification & Hardening Checklist (`firestore.rules`)

## Data Invariants
1. Every document inside `/workspaces/{workspaceId}/...` belongs strictly to an authenticated verified user (`request.auth.uid == ownerUid`, parent workspace verified via `get()`).
2. `DemoWalletState.balancePaise` is constrained strictly to `0 <= balancePaise <= 100000000` (max cumulative demo balance ₹10,00,000 = 100,000,000 paise).
3. `WalletLedgerEntry`, `SimulatedRefund`, and `AuditLogEvent` records are append-only (`allow update, delete: if false;`) to prevent silent historical ledger tampering.
4. User PII (`email`, `displayName`) is isolated in `/users/{userId}/private/profile` readable and writable strictly by the owner.

## Adversarial Payloads Verified Against Rules ("Dirty Dozen")
1. Unauthenticated read on `/workspaces/ws1` -> `PERMISSION_DENIED` (Master Gate requires signed-in + email verified).
2. Cross-tenant `get` on another user's workspace or wallet -> `PERMISSION_DENIED` (`ownerUid` mismatch).
3. Blanket `list` without `resource.data.ownerUid == request.auth.uid` filter -> `PERMISSION_DENIED`.
4. Unverified email spoof (`email_verified: false`) -> `PERMISSION_DENIED`.
5. Shadow-field injection on create (`isLiveMode: true`, `adminOverride: true`) -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
6. Wallet top-up exceeding cumulative ₹10,00,000 (`balancePaise > 100000000`) or negative balance -> `PERMISSION_DENIED`.
7. Modifying `ownerUid` or `createdAt` on workspace update -> `PERMISSION_DENIED` (immutable field checks).
8. Path-variable poisoning (`workspaceId` > 128 chars or non-alphanumeric) -> `PERMISSION_DENIED` (`isValidId()`).
9. Backdating `createdAt` or `updatedAt` timestamps (`!= request.time`) -> `PERMISSION_DENIED`.
10. Deleting or mutating an existing `walletLedger` entry -> `PERMISSION_DENIED`.
11. Deleting or mutating an existing `auditLogs` entry -> `PERMISSION_DENIED`.
12. Accessing another user's `/users/{otherUid}/private/profile` PII document -> `PERMISSION_DENIED`.
