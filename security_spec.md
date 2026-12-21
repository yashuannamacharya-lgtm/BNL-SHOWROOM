# Security Specification — BNL Showroom Firestore

## Data Invariants
1. Every document in `/inquiries/{inquiryId}` belongs to exactly one authenticated, email-verified user (`userId == request.auth.uid`).
2. `createdAt` must equal `request.time` on creation and is immutable thereafter.
3. `status` must start as `'new'`, may only be updated by the verified showroom admin (`yashuannamacharya@gmail.com` with `email_verified == true`), and is locked once it reaches `'completed'`.
4. Only the submitting owner or the verified showroom admin may `get`, `list`, or `delete` an inquiry (strict PII isolation).
5. All document IDs, strings, enums, and keys are strictly bounded and validated against ghost fields.

## Dirty Dozen Adversarial Payloads (must return PERMISSION_DENIED)
1. Unauthenticated `create` on `/inquiries/inq-1`.
2. Authenticated `create` with `email_verified: false`.
3. `create` spoofing `userId` to another user's UID.
4. `create` injecting a ghost field (`isAdmin: true`).
5. `create` with invalid `status: "completed"` shortcut.
6. `create` with client-forged `createdAt` timestamp (not `request.time`).
7. `create` with invalid email string (`"not-an-email"`).
8. `create` with oversized `message` (> 1500 chars) or oversized `inquiryId` (> 128 chars).
9. Non-owner `get` on another user's `/inquiries/{inquiryId}`.
10. Blanket `list` without matching `userId == request.auth.uid` (for non-admin).
11. Non-admin `update` attempting to change `status` or spoof `admin` email with `email_verified: false`.
12. Admin `update` on an inquiry whose existing `status` is already `'completed'`, or attempting to modify `userId` / `createdAt`.
