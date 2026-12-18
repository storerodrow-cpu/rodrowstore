# RODROW Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: Unmatched Firestore paths are denied for all read and write operations.
2. **Admin Isolation**: Only verified users whose email matches the store owner or who have a document in `/admins/{uid}` (managed strictly via Firebase Console) can mutate `products`, `categories`, `coupons`, `settings`, or update/delete `orders`.
3. **No Self-Assigned Roles**: Client creation/updates on `/users/{uid}` force `role == 'customer'` and block changing `role` or `uid`.
4. **PII Isolation**: `/orders/{orderId}` and `/users/{userId}` can only be read by the document owner or an admin. Public order tracking uses `/orderTracking/{orderNumber}` which stores zero PII (`orderNumber`, `status`, `paymentMethod`, `paymentStatus`, `total`, `district`, `itemCount`, timestamps only) and blocks `list` queries.
5. **Order Integrity**: Orders must be created with `status == 'pending'`, `uid == request.auth.uid`, server timestamps (`request.time`), valid BD phone format, bounded `items` array (`1..20`), and exact total arithmetic (`total == subtotal + deliveryCharge - discount`).

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated `create` on `/products/p1` -> `PERMISSION_DENIED`
2. Verified customer `create` on `/users/u1` with `role: 'admin'` -> `PERMISSION_DENIED`
3. Verified customer `update` on `/users/u1` changing `role` to `'admin'` -> `PERMISSION_DENIED`
4. Verified customer `get` on `/orders/otherUserOrder` -> `PERMISSION_DENIED`
5. Verified customer `list` on `/orders` without `uid == auth.uid` filter -> `PERMISSION_DENIED`
6. Verified customer `create` on `/orders/o1` with `status: 'delivered'` -> `PERMISSION_DENIED`
7. Verified customer `create` on `/orders/o1` with `total: 1` when `subtotal: 2500, deliveryCharge: 60, discount: 0` -> `PERMISSION_DENIED`
8. Verified customer `update` on `/orders/o1` changing `status` to `'confirmed'` -> `PERMISSION_DENIED`
9. Unverified email user spoofing admin email (`email_verified: false`) -> `PERMISSION_DENIED`
10. Attacker `create` on `/admins/attackerUid` -> `PERMISSION_DENIED`
11. Unauthenticated `list` on `/coupons` -> `PERMISSION_DENIED`
12. Shadow field injection (`isDiscounted: true`) on `/orders/o1` or `/users/u1` -> `PERMISSION_DENIED`
