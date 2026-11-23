# Project Bug Audit Report

- **Project:** Veer Hanuman Express Transport Broker Management System
- **Audit date:** 23 November 2026
- **Scope:** Electron/React desktop client, Express API, MongoDB integration code, and development startup flow

## Summary

The reported blank broker profile was caused by a frontend/API data-shape mismatch. The profile view expected route fleet data to be an array, while the API returns an object keyed by route. That crash was fixed and the profile modal was manually verified in Electron.

The audit also found and fixed booking, availability, pagination, boolean parsing, date handling, backup, health-status, development-launch, and route-search visibility issues. Eight isolated unit tests pass and the production frontend build succeeds.

## Completed fixes

| Area | Issue found | Completed fix |
| --- | --- | --- |
| Broker profile | Profile view called `.find()` on route fleet data returned as an object, causing the view to render blank. | Added route fleet normalization that accepts the API object shape and legacy array shape. Manually verified the profile modal in Electron. |
| Vehicle booking | Inactive vehicles could still be booked. | Booking endpoint now requires an active vehicle; the UI disables booking for inactive vehicles. |
| Broker availability | Vehicles for inactive or archived brokers could appear available or affect fleet totals. | List status and fleet statistics now consistently account for active brokers. Booking is rejected for inactive or archived brokers. |
| Broker filters | Availability filtering after pagination caused incorrect records, page contents, and totals. | Availability is computed and filtered before pagination. |
| Route search | A route could be labeled an exact match based on a single record even when the broker's total available quantity was insufficient. | Exact-match status now uses aggregate matching quantity. |
| Route broker visibility | Route Search hid a broker that served the corridor because it had no linked vehicle records. | Search now shows the route-qualified broker as a clearly labeled “No matching vehicles” row, separate from available vehicle results. A read-only check confirmed Bhiwandi → Chennai returns one route broker and zero vehicle matches. |
| Boolean validation | JavaScript truthiness treated the string `"false"` as true. | Vehicle validation parses explicit booleans and `"true"`/`"false"`, and rejects ambiguous values. |
| Broker dropdown | Client requested 100 records while the API caps page size at 50. | Client now fetches active brokers in pages of 50. |
| Filter navigation | Removing a filter chip could leave the user on an empty/out-of-range page. | Removing a chip resets the list to page one. |
| Concurrent requests | A slower response for an old filter could overwrite newer results. | Broker and vehicle lists ignore stale responses. |
| Date inputs | UTC conversion could shift the selected date in some time zones. The vehicle edit form had a remaining UTC conversion path. | Create and edit forms now preserve date-only values and format timestamps using the local calendar date. |
| Backup/restore | Admin password hashes are excluded from normal model queries and could be missing from backups. | Backup export explicitly selects the protected password hash field. |
| Settings | Database status was hard-coded as healthy. | Settings now fetches and displays backend health status. |
| Electron development launch | Inherited `ELECTRON_RUN_AS_NODE=1` could make Electron launch as plain Node. | Added a launcher that removes the inherited variable before starting Electron. |
| Development docs | README referenced a nonexistent development command. | Updated the documented command to `npm run dev`. |

## Verification completed

- `npm test`: **8 passed, 0 failed**.
- `npm run build`: **passed**.
- `node --check` on changed backend and Electron launcher files: **passed**.
- `git diff --check`: **passed**; Git reported line-ending conversion notices only.
- Backend health endpoint returned healthy with the database connected during verification.
- The profile modal was opened and visually checked in Electron.
- Scanned application and backend source for `TODO`, `FIXME`, and `HACK` markers; none were found in the scanned code.

## Integration-test limitation

The existing `server/scripts/verify*.js` integration scripts create, update, and delete records. The configured backend connects to MongoDB Atlas, so these scripts were not run against that database. Run them only after configuring an isolated test database and test credentials. The isolated unit tests do not replace end-to-end verification against a test database.

## Port 5000 startup note

The reported `EADDRINUSE` error occurred because the backend started earlier for verification was still listening on port 5000 when a second `npm run dev` process started. The earlier process was stopped and port 5000 was confirmed free. This was a duplicate-process conflict, not an application code defect; nodemon can be restarted with `rs` in its waiting terminal.

## Audit status

The listed code fixes and local verification are complete. Database-backed integration verification remains pending an isolated test database.
