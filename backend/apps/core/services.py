import logging

from django.db import DatabaseError, connection

logger = logging.getLogger(__name__)


def database_answers() -> bool:
    """Ask the database a real question, because an open connection can still be broken."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            return bool(cursor.fetchone() == (1,))
    except DatabaseError:
        # The reason goes to the log only. It can contain host and user names.
        logger.exception("The database did not answer the health check")
        return False
