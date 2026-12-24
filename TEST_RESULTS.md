# ZikraHub — final local verification

Tested on 24 December 2026 using Python 3.12.16, Django 5.2.20,
Django REST Framework 3.18.3, Node 24.24.0, React/Vite installed via
the included package lock. TiDB dialect 5.2.1 was downloaded, and the
production database settings were configured for it. Native mysqlclient
could not be built here because the executor lacks the platform's
MySQL/MariaDB development headers. The documented Ubuntu installation
includes the required development headers; it still needs a live test.

## Branding verification

Re-run after changing the public name to ZikraHub. Confirmed the exact supplied SVG is included in the production build, a cropped emblem is used for the favicon and navigation, and the royal blue/gold/ivory theme, API routes, schema, and TiDB connection settings remain intact.

## Passed checks

| Test | Result |
|---|---|
| Django check | PASS — 0 issues |
| Migration consistency | PASS — no model changes |
| Fresh local SQLite schema and course data migration | PASS |
| Django/API behavior | PASS — 16/16 |
| Frontend domain logic (Node test runner) | PASS — 6/6 |
| Vite production compilation | PASS |
| React DOM + real Django HTTP API integration tests (jsdom) | PASS — 2/2 |
| Catalog comparison with earlier frontend | PASS — all 24 courses, 140 semester definitions across courses |

**Total automated tests: 24 passed, 0 failed** in the final run.

The integration scenario included registration and success dialog,
login and success dialog, editing the name, adding a subject, configuring
internal exams, saving marks and attempts, unmounting/remounting the
app and retrieving saved marks, completing all four semesters of a test
course, starting the unique 15-day timer, and signing out. A second
scenario tested the invalid-login error dialog.

The 16 API tests include: course catalog/health, automatic semesters,
case-insensitive duplicate email rejection, eligibility and password
validation, protected routes, name editing, mark/attempt storage,
invalid mark rejection, zero and special values, partial completion
rejection, concurrent revision conflicts, ownership isolation, 15-day
deadline and post-deadline rejection, reopening an incomplete semester
before course completion, JWT rotation/logout, and secure password reset.

The isolated tests never read or write Aiven or your TiDB instance.
The production database config is TiDB only; SQLite is explicitly used
for isolated testing. No real student or credential data is included.

## Pending live validation

- TiDB Cloud connection, native mysqlclient on WSL/Linux, and real TiDB
  schema migration (requires the user's credentials and network).
- Real Chrome visual rendering and responsive layout inspection; browser
  installation was blocked in the assistant's environment. React DOM
  interaction tests did run; they do not establish pixel accuracy.
- SMTP account delivery, Render/Vercel deployment, and live hosting.

Run the instructions in README.md to perform the final live check.
