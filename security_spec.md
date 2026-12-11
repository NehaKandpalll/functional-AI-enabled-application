# Firestore Security Specification

## 1. Data Invariants
1. A `UserProfile` at `/users/{userId}` can only be read, created, or updated by the verified Google-authenticated user whose `request.auth.uid == userId`. Listing `/users` is denied.
2. A `SavedAnalysis` at `/analyses/{analysisId}` cannot exist without an existing parent `UserProfile` at `/users/$(request.auth.uid)` and `ownerId == request.auth.uid`.
3. `ownerId` and `createdAt` are immutable once created. `createdAt` and `updatedAt` must equal `request.time`.
4. All arrays stored inside `profile` (`columns`, `qualityFlags`, `highCorrelationPairs`, `previewRows`, `headerNormalizationNotes`) are strictly size-bounded.
5. List queries on `/analyses` are strictly rule-enforced with `resource.data.ownerId == request.auth.uid`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{uid}` or `/analyses/{id}`.
2. Unverified email user (`email_verified == false`) attempting to create `/users/{uid}` or `/analyses/{id}`.
3. Cross-user read (`get`) of `/users/otherUid` or `/analyses/otherAnalysisId`.
4. Blanket `list` query on `/users` or `/analyses` without matching `where('ownerId', '==', uid)`.
5. Identity spoofing on create: `/analyses/{id}` with `ownerId: "victimUid"`.
6. Shadow/ghost field injection: `/analyses/{id}` including `{ isAdmin: true }` or extra keys.
7. Orphaned write: creating `/analyses/{id}` before `/users/{uid}` exists.
8. Oversized ID poisoning: document ID exceeding 128 chars or containing invalid characters (`../evil`).
9. Timestamp spoofing: `createdAt` or `updatedAt` set to a client-chosen timestamp instead of `request.time`.
10. Immutable field tampering: updating `ownerId` or `createdAt` on an existing `/analyses/{id}` doc.
11. Unbounded array attack: `profile.columns` with `> 250` items or `profile.previewRows` with `> 10` items.
12. Value poisoning on update: changing `rowCount` to a string or `fileName` to >200 chars during update.
