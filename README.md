# ZikraHub — fresh application

A personal academic Memory Book with a royal blue, gold and ivory interface. The original uploaded ZikraHub logo is included unchanged; the favicon is its compact emblem crop.
React/Vite frontend, Django 5.2 REST backend, and **TiDB Cloud Starter** as the
live database. The project is completely new and does not depend on Aiven or
the old Aiven-hosted project code/data.

## Included features

- Registration, email/password login, success/error dialogs, JWT access and
  rotating refresh tokens, logout, password reset.
- 24 course definitions, selected course and unique email per account,
  automatic semester records for each new student.
- Profile name editing. Admission-year eligibility uses the earlier project's
  calendar-year rule for new registrations; registered students can continue
  reading their memories after graduating.
- Configurable 0–12 internal exams per semester, subject and marks
  editing/removal, external maxima, zero marks and special values (-, N/A,
  NIL), examination attempt status and dates.
- Draft save and explicit semester completion. Completing all semesters
  does not start the timer automatically: confirm **Complete course** to
  start one 15-day window. Edits during the window must keep semesters
  complete; after expiry the server rejects academic changes. Profile name
  editing is still permitted.
- Individual ownership checks: APIs derive the student from the authenticated
  user, not a student ID supplied by the client.
- React responsive layout and new Memory Book design.

## Folder structure

    ZikraHub/
      backend/
        config/
        marks/
          management/
          migrations/
        manage.py
        requirements.txt
        requirements-test.txt
        isrgrootx1.pem
        .env.example
        Dockerfile
      frontend/
        src/
        tests/
        package.json
        package-lock.json
        .env.example
        vercel.json
      scripts/test-local.sh
      README.md
      TEST_RESULTS.md

## Step 1 — prepare the NEW project

Extract or create the project in a new folder, e.g. `C:\ZikraHub`.
Open the folder in VS Code. Keep the two subfolders. Do not copy files from
the former backend into them.

In DBeaver, on your existing TiDB connection, check the new database:

    USE memorable_marks;
    SHOW TABLES;

The existing database name remains memorable_marks; renaming the public brand does not require renaming the TiDB database. It should be empty before the first migration of a fresh installation. If there are pre-existing
tables from a different project/schema, **do not drop them**. Create another
fresh database (e.g. memorable_marks_v2) and use that name in DB_NAME below.

## Step 2 — install Django dependencies on Ubuntu/WSL

Your native Windows mysqlclient driver previously failed with TLS
SEC_E_DECRYPT_FAILURE. Use Ubuntu/WSL (which uses a different native driver
build) rather than disabling TLS. Python 3.12 is the tested local version.

Open PowerShell and enter:

    wsl

Then, in Ubuntu:

    sudo apt update
    sudo apt install -y python3-venv python3-dev default-libmysqlclient-dev build-essential pkg-config ca-certificates
    cd /mnt/c/ZikraHub/backend
    mkdir -p ~/.venvs
    python3 -m venv ~/.venvs/zikrahub
    source ~/.venvs/zikrahub/bin/activate
    python -m pip install --upgrade pip
    python -m pip install -r requirements.txt

Adjust the path if you used another location. Do not activate a Windows
virtual environment inside Ubuntu. Native mysqlclient must be built against
the Ubuntu client development libraries.

## Step 3 — configure TiDB credentials

Inside the backend, copy the example (do not overwrite an already configured
.env):

    cp -n .env.example .env
    python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"

Open backend/.env. Set DJANGO_SECRET_KEY to the generated secret and the
five DB_* settings using TiDB Cloud's Connect dialog. The full username
includes the instance prefix. Do not share the password, generated secret,
or full credential-bearing connection URI.

The public ISRG Root X1 certificate is included at backend/isrgrootx1.pem.
The production settings use django_tidb with ssl_mode=VERIFY_IDENTITY
and a CA certificate; certificate verification must not be disabled.
If TiDB's Connect page recommends a different trust bundle in the future,
set DB_CA_PATH to that valid certificate bundle.

## Step 4 — final database test and migration

In the activated Ubuntu venv, from the backend directory:

    python manage.py check_tidb
    python manage.py migrate --noinput
    python manage.py check
    python manage.py runserver 0.0.0.0:8000

Stop if check_tidb fails. Its SELECT is read-only. Share the final error,
but never credentials. The migrations automatically create all tables and
seed the 24 courses; no manual SQL inserts or seed command are required.

Open http://127.0.0.1:8000/api/health/ and expect:

    {"status":"ok","database":"connected"}

The normal settings always use TiDB; there is no automatic SQLite fallback.

## Step 5 — run React

Install Node.js 22.12+ (or another Vite-supported recent Node release).
Open a separate terminal in the frontend directory. On Windows PowerShell:

    cd C:\ZikraHub\frontend
    Copy-Item .env.example .env
    npm ci
    npm run dev

If using WSL for the frontend, use `cp -n .env.example .env` in place of
Copy-Item. VITE_API_URL must point to the Django API including /api.
Open http://localhost:5173 and register a new student.

For the final live TiDB check: register, login, edit the name, add a subject,
save marks, refresh, then verify records in DBeaver. For example:

    USE memorable_marks;
    SELECT id, email FROM marks_user;
    SELECT * FROM marks_studentprofile;
    SELECT * FROM marks_semesterrecord;
    SELECT * FROM marks_subject;

These are read-only. When checking student information, do not share real
private records in screenshots. Test data is not automatically copied from
the old Aiven instance.

## Local automated testing (already performed)

To reproduce the isolated tests without your cloud credentials, use an
environment with Python/Node installed:

    cd backend
    python -m pip install -r requirements-test.txt
    cd ../frontend
    npm ci
    cd ..
    bash scripts/test-local.sh

This script runs Django checks, migrations consistency, 16 API/model
tests, 6 frontend logic tests, a production build, and 2 full React DOM
integration tests talking to the actual local Django API. It starts a
temporary SQLite server and removes the temporary database afterward.
Do not use config.test_settings for live operation or deploy with it.
A native-browser rendering test could not be completed in the assistant
environment because the installed Chromium binary was missing and browser
downloads were denied. See TEST_RESULTS.md.

## Password reset email

Password reset includes a generic request response, one-hour token, new
password validation, single-use links, and token invalidation. For
development, Django prints the email and link to the terminal. Before
public deployment, configure a real SMTP provider using EMAIL_BACKEND=
django.core.mail.backends.smtp.EmailBackend, EMAIL_HOST, EMAIL_PORT,
EMAIL_HOST_USER, EMAIL_HOST_PASSWORD, EMAIL_USE_TLS, DEFAULT_FROM_EMAIL.
Set FRONTEND_URL to your actual Vercel HTTPS origin, so the reset link goes
to the correct site. SMTP delivery has not been tested against a live account.

## Render and Vercel deployment (after the final TiDB test)

Push the new repository to GitHub. Never commit .env, passwords, keys,
venvs, node_modules or student data; the included .gitignore excludes these.
The public CA certificate is safe to commit.

- **Render:** Create a web service with Docker runtime and root directory
  backend. The provided Dockerfile installs native MySQL libraries, performs
  migrations/collectstatic, and starts Gunicorn on Render's PORT. Set the
  DB_* variables and a new DJANGO_SECRET_KEY through the dashboard, along
  with FRONTEND_URL, CORS_ALLOWED_ORIGINS and appropriate
  DJANGO_ALLOWED_HOSTS. Add /api/health/ as health-check path. Set SMTP
  credentials there when needed. Confirm access control and live data
  persistence before accepting real records.
- **Vercel:** Use frontend as root directory, Vite build command npm run
  build and dist output. Set VITE_API_URL to your Render URL plus /api,
  and rebuild after changing it. The SPA rewrite supports reset links.
- Use a non-root, appropriately privileged application database user for
  production; use separate migration privileges when practical. Export
  periodic backups of the real TiDB records to secure storage.
- Schedule maintenance such as Django's flushexpiredtokens command to remove
  expired JWT records; ensure rate limits work across production instances.

The source includes no real credentials. Both local and deployment
instructions require your final live configuration.
