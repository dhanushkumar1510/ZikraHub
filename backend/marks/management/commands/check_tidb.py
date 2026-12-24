"""Read-only TiDB connectivity check."""

from pathlib import Path
from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from django.conf import settings


class Command(BaseCommand):

    help = "Verify the selected TiDB database and TLS configuration."

    def handle(self, *args, **options):

        database = settings.DATABASES["default"]

        if database["ENGINE"] != "django_tidb":
            raise CommandError(
                "The active database is not TiDB."
            )

        config = database["OPTIONS"]

        if not (
            config.get("ssl_verify_cert") is True
            and config.get("ssl_verify_identity") is True
        ):
            raise CommandError(
                "TLS identity verification must be enabled."
            )

        cert = Path(config.get("ssl_ca") or "")

        if not cert.is_file():
            raise CommandError(
                "The configured CA certificate is missing."
            )

        try:

            with connection.cursor() as cursor:

                cursor.execute("SELECT DATABASE(), VERSION()")

                name, version = cursor.fetchone()

        except Exception as exc:

            raise CommandError(
                f"TiDB connection failed ({type(exc).__name__}). "
                "Check host, port, credentials, certificate and network."
            ) from None

        if name != database["NAME"]:
            raise CommandError(
                "Connected to a different database than expected."
            )

        if "tidb" not in version.lower():
            raise CommandError(
                "The selected server does not identify itself as TiDB."
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"TiDB connection successful. "
                f"Database: {name}. Server: {version}"
            )
        )