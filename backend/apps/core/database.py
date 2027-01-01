"""The restricted account that the running server uses to reach PostgreSQL.

Whoever owns a table is exempt from its row policies. So the owner only runs migrations, and the
server gets an account of its own that can do no more than this list says.
"""

from django.db import connection, transaction
from psycopg import sql

# What the server may do with each table. A table that isn't listed stops the deployment.
ACCESS: dict[str, tuple[str, ...]] = {
    "accounts_user": ("SELECT", "INSERT", "UPDATE"),
    "accounts_session": ("SELECT", "INSERT", "UPDATE", "DELETE"),
    "accounts_signinattempt": ("SELECT", "INSERT", "DELETE"),
    # No INSERT: only the owner makes reset links.
    "accounts_passwordreset": ("SELECT", "DELETE"),
    "tenancy_organisation": ("SELECT", "INSERT", "UPDATE"),
    "tenancy_membership": ("SELECT", "INSERT", "UPDATE", "DELETE"),
    "tenancy_invitation": ("SELECT", "INSERT", "UPDATE", "DELETE"),
    # Append-only. A trigger refuses the rest, even to the owner.
    "audit_auditevent": ("SELECT", "INSERT"),
    "registry_aisystem": ("SELECT", "INSERT", "UPDATE"),
    "registry_systemversion": ("SELECT", "INSERT"),
    "reviews_review": ("SELECT", "INSERT", "UPDATE"),
    "reviews_risk": ("SELECT", "INSERT", "UPDATE", "DELETE"),
    "reviews_step": ("SELECT", "INSERT"),
    "reviews_classification": ("SELECT", "INSERT"),
    "reviews_decision": ("SELECT", "INSERT"),
    "reviews_condition": ("SELECT", "INSERT", "UPDATE"),
    "django_migrations": ("SELECT",),
    # Django creates these, but Countersign has its own roles and doesn't use them.
    "django_content_type": (),
    "auth_group": (),
    "auth_group_permissions": (),
    "auth_permission": (),
}


@transaction.atomic
def prepare_server_account(name: str, password: str) -> None:
    """Create the account or bring it up to date. Runs as the owner, after the migrations."""
    account = sql.Identifier(name)
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_user")
        if cursor.fetchone() == (name,):
            raise ValueError("The server's account must differ from the owner of the tables.")
        cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        tables = {str(row[0]) for row in cursor.fetchall()}
        if tables != set(ACCESS):
            names = ", ".join(sorted(tables ^ set(ACCESS)))
            raise ValueError(f"ACCESS in apps/core/database.py and the database differ: {names}")

        cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [name])
        verb = sql.SQL("ALTER" if cursor.fetchone() else "CREATE")
        statement = sql.SQL("{} ROLE {} LOGIN PASSWORD {}")
        cursor.execute(statement.format(verb, account, sql.Literal(password)))
        for text in (
            "GRANT USAGE ON SCHEMA public TO {}",
            "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {}",
            "GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {}",
        ):
            cursor.execute(sql.SQL(text).format(account))
        for table, rights in ACCESS.items():
            if rights:
                grant = sql.SQL("GRANT {} ON {} TO {}")
                what = sql.SQL(", ").join(sql.SQL(right) for right in rights)
                cursor.execute(grant.format(what, sql.Identifier(table), account))
    if escapes_row_security(name):
        raise ValueError(f"{name} is exempt from row-level security.")


def escapes_row_security(account: str | None = None) -> bool:
    """Whether the policies don't apply to an account, by default the one in use now."""
    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT r.rolsuper OR r.rolbypassrls OR EXISTS (
                SELECT 1 FROM pg_class c
                WHERE c.relrowsecurity AND pg_has_role(r.oid, c.relowner, 'MEMBER')
            )
            FROM pg_roles r WHERE r.rolname = coalesce(%s, current_user)
            """,
            [account],
        )
        row = cursor.fetchone()
    return row is None or bool(row[0])
