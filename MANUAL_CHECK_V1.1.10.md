# VHE BMS v1.1.10 Manual QA

Before release, manually validate Changes #1–#10 as well as the checklist below. Automated tests do not mark these device checks as passed.

## N. CALL DRIVER — CHANGE #11

- [ ] Active Load with driver number shows Call Driver on Android
- [ ] Call Driver opens native phone dialer
- [ ] Correct driver number is prefilled
- [ ] Phone call does NOT start automatically
- [ ] User must manually press Call
- [ ] Load Details shows Call Driver
- [ ] Delivered Register behavior is correct where implemented
- [ ] Load without driver number does not show broken Call Driver action
- [ ] `+91` formatted number works
- [ ] Number containing spaces/hyphens works
- [ ] Admin can use Call Driver
- [ ] Employee can use Call Driver
- [ ] Employee receives no additional edit permission
- [ ] Android does not request direct phone-call permission
- [ ] Call Driver button fits at 360/390/412px
- [ ] Existing View/Delivery/PDF/Print/WhatsApp actions remain usable

## O. MULTI-ADMIN — CHANGE #12

- [ ] Admin 1 can sign in with their own email and password
- [ ] Admin 1 can sign in with their own User ID and password
- [ ] Admin 1 creates Admin 2 from Settings → Admin Management → Add Admin
- [ ] Admin 2 receives a distinct email, User ID and password
- [ ] Admin 1 can still sign in after Admin 2 is created
- [ ] Admin 2 can sign in with their own email and password
- [ ] Admin 2 can sign in with their own User ID and password
- [ ] Admin 1 and Admin 2 cannot authenticate using the other account's password
- [ ] An Admin cannot use another Admin's email or User ID
- [ ] An Employee cannot reuse an Admin's email or User ID
- [ ] An Admin cannot reuse an Employee's email or User ID
- [ ] Admin 1 changing own credentials updates only Admin 1
- [ ] Admin 2 changing own credentials updates only Admin 2
- [ ] Each Admin can change their own email after confirming current password
- [ ] A duplicate email or User ID is rejected with a useful message
- [ ] Admin 1 and Admin 2 see the same permitted BMS data
- [ ] Load audit entries identify the Admin who performed the action
- [ ] Admin-only routes reject Employees and unauthenticated requests
- [ ] Employee permissions and navigation remain unchanged
- [ ] Existing Admin login works without a schema migration
- [ ] No plaintext password is stored or returned
- [ ] Signing out/in works independently for both Admin accounts
- [ ] Session expiry/deactivation behaviour remains enforced per account
