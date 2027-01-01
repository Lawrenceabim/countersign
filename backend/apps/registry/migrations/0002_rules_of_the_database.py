from django.db import migrations

from apps.tenancy.rls import keep_apart

# PostgreSQL's own foreign key checks ignore row policies. With the organisation inside the key,
# a system can't point at a member of another organisation, nor a version at another's system.
SAME_ORGANISATION = """
    ALTER TABLE registry_aisystem ADD CONSTRAINT system_owner_same_organisation
        FOREIGN KEY (organisation_id, owner_id)
        REFERENCES tenancy_membership (organisation_id, id) ON DELETE SET NULL (owner_id);
    ALTER TABLE registry_systemversion ADD CONSTRAINT version_system_same_organisation
        FOREIGN KEY (organisation_id, system_id)
        REFERENCES registry_aisystem (organisation_id, id);
"""

# The server's account has no right to do this anyway. The trigger stops the owner too.
FINAL = """
    CREATE FUNCTION registry_version_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        RAISE EXCEPTION 'A saved version is final: % refused', TG_OP
            USING ERRCODE = 'insufficient_privilege';
    END $$;
    CREATE TRIGGER version_no_change BEFORE UPDATE OR DELETE ON registry_systemversion
        FOR EACH STATEMENT EXECUTE FUNCTION registry_version_is_final();
"""


class Migration(migrations.Migration):
    dependencies = [("registry", "0001_initial")]

    operations = [
        keep_apart("registry_aisystem"),
        keep_apart("registry_systemversion"),
        migrations.RunSQL(
            SAME_ORGANISATION,
            """
            ALTER TABLE registry_systemversion DROP CONSTRAINT version_system_same_organisation;
            ALTER TABLE registry_aisystem DROP CONSTRAINT system_owner_same_organisation;
            """,
        ),
        migrations.RunSQL(FINAL, "DROP FUNCTION registry_version_is_final() CASCADE"),
    ]
