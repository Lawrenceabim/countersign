"""Row-level security for migrations: the database itself keeps organisations apart.

Migrations that are merged use these functions, so change what they do only by adding new ones.
"""

from django.db.migrations import RunSQL


def _setting(name: str) -> str:
    # After its first use on a connection, a setting reads as '' and not as NULL. NULL equals
    # nothing, so without a setting no row matches.
    return f"NULLIF(current_setting('{name}', true), '')"


ORGANISATION = f"{_setting('app.organisation_id')}::uuid"
USER = f"{_setting('app.user_id')}::uuid"
INVITATION = _setting("app.invitation_hash")


def keep_apart(table: str, column: str = "organisation_id", also_visible: str = "") -> RunSQL:
    """Allow only rows of the current organisation, for reading and for writing.

    `also_visible` is a condition for rows that can be read, but not changed, before the
    organisation is known.
    """
    inside = f"{column} = {ORGANISATION}"
    extra = f"CREATE POLICY also_visible ON {table} FOR SELECT USING ({also_visible});"
    return RunSQL(
        sql=f"""
            ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;
            CREATE POLICY own_organisation ON {table} USING ({inside}) WITH CHECK ({inside});
            {extra if also_visible else ""}
        """,
        reverse_sql=f"""
            DROP POLICY IF EXISTS also_visible ON {table};
            DROP POLICY own_organisation ON {table};
            ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;
        """,
    )
