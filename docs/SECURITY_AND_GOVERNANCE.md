# GTMI SAMS: Security, Data Protection and Governance

## Sessions
- Access token (15 min) is held in memory only; a refresh cookie (httpOnly, SameSite=Strict, Secure in production) keeps a person signed in for `SESSION_HOURS` (default 8).
- Reopening the tab restores the session silently while the cookie is valid; after that the user signs in again.
- Idle timeout: 30 minutes without activity, with a 60-second "Stay signed in" warning (`frontend/js/session.js`). Works across tabs.
- Printing/transcripts use a 60-second single-purpose print token, never the real access token in a URL.

## Accounts and passwords
- Minimum 10 characters, letter and number, not a common password, not containing the email name, no repeated single character. Live strength hint on the change form.
- Passwords stored as bcrypt hashes. Login attempts rate-limited per email + IP; failures are audited.

## Access control (governance)
- Roles: ADMIN, INSTRUCTOR, STUDENT; server enforces role on every route.
- Receipt images viewable by ADMIN only; each view audited (`VIEW_RECEIPT`).
- Admin "Audit log" screen lists who did what and when.

## Data protection
- `Cache-Control: no-store` on all /api responses; Permissions-Policy header.
- Privacy page (`privacy.html`) and consent checkbox on the application form.
- Recommended operations: weekly TiDB export, rotate JWT secrets if leaked, set `SESSION_HOURS` per policy.

## To be decided by GTMI management
Record retention periods, who the data-protection contact is, and the forgot-password process (not yet self-service).

## Forgotten passwords (self-service)
- "Forgot your password?" on the sign-in page asks for the account email. The reply is always the same whether or not the email exists (no account enumeration).
- A random single-use token is emailed as a link (`APP_URL/#reset=TOKEN`). Only its SHA-256 hash is stored; it expires after 30 minutes and is void once used or when a newer one is requested.
- The token sits after `#`, so browsers never send it to any server or log; the page removes it from the address bar immediately.
- Setting a new password follows the password policy, ends every other signed-in session (`passwordChangedAt`), and is written to the audit log (`PASSWORD_RESET_REQUEST`, `PASSWORD_RESET`).
- Requires SMTP on Render: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`; optional `APP_URL` (e.g. https://gtmi-sams.onrender.com).
- Fallback: an administrator can still issue a temporary password after verifying the person's identity; the user must change it at first sign-in.

## Finance reports
Administrators: Finance reports screen → date range → on-screen ledger, Print/PDF, or Excel (Summary, Application fees, Tuition payments, Student balances). Every download is audit-logged (`REPORT_EXPORT`).

## Accessibility (v77)
Checked with axe-core against WCAG 2.1 A and AA on the public page (desktop and phone width): 0 violations. Includes: colour contrast of at least 4.5:1 for text, 17px base text size, labelled form fields, correct heading order, skip-to-content link, visible keyboard focus (3px blue ring), 44px touch targets on expandable sections, reduced-motion and forced-colours support. Long sections (about GTMI, documents, payment steps, sample transcript) are collapsible `<details>` elements, which work with keyboard and screen readers.

## Access history

Administrators can see who has signed in (Access history in the sidebar): person, time, result (signed in or failed), IP address and a short device label such as "Chrome on Windows". It is built from the audit log's sign-in entries. The full browser string is not stored. Only people who sign in are recorded; visitors to the public pages are not tracked by the application. IP addresses are kept to detect misuse and are visible to administrators only.

## Sign-in location (Access history)
When an admin opens Access history, the IP addresses shown are looked up (once each, cached) with the free ipwho.is service over HTTPS to show an approximate town and country. Only the IP address is sent, never a name or email. Nothing is looked up at sign-in. VPNs and mobile networks can give a wrong place, so it is a hint, not proof. Set `GEO_LOOKUP=off` in Render to disable it.
