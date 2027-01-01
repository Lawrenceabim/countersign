from django.db import migrations

from apps.tenancy.rls import keep_apart

# With the organisation inside the key, nothing can point into another organisation.
SAME_ORGANISATION = """
    ALTER TABLE reviews_review ADD CONSTRAINT review_system_same_organisation
        FOREIGN KEY (organisation_id, system_id)
        REFERENCES registry_aisystem (organisation_id, id);
    ALTER TABLE reviews_risk ADD CONSTRAINT risk_review_same_organisation
        FOREIGN KEY (organisation_id, review_id)
        REFERENCES reviews_review (organisation_id, id) ON DELETE CASCADE;
    ALTER TABLE reviews_step ADD CONSTRAINT step_review_same_organisation
        FOREIGN KEY (organisation_id, review_id)
        REFERENCES reviews_review (organisation_id, id);
    ALTER TABLE reviews_step ADD CONSTRAINT step_version_same_organisation
        FOREIGN KEY (organisation_id, version_id)
        REFERENCES registry_systemversion (organisation_id, id);
"""

# The server's account has no right to do this anyway. The trigger stops the owner too.
FINAL = """
    CREATE FUNCTION reviews_step_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        RAISE EXCEPTION 'A step of a review is final: % refused', TG_OP
            USING ERRCODE = 'insufficient_privilege';
    END $$;
    CREATE TRIGGER step_no_change BEFORE UPDATE OR DELETE ON reviews_step
        FOR EACH STATEMENT EXECUTE FUNCTION reviews_step_is_final();
"""


class Migration(migrations.Migration):
    dependencies = [
        ("reviews", "0001_initial"),
        ("registry", "0002_rules_of_the_database"),
    ]

    operations = [
        keep_apart("reviews_review"),
        keep_apart("reviews_risk"),
        keep_apart("reviews_step"),
        migrations.RunSQL(
            SAME_ORGANISATION,
            """
            ALTER TABLE reviews_step DROP CONSTRAINT step_version_same_organisation;
            ALTER TABLE reviews_step DROP CONSTRAINT step_review_same_organisation;
            ALTER TABLE reviews_risk DROP CONSTRAINT risk_review_same_organisation;
            ALTER TABLE reviews_review DROP CONSTRAINT review_system_same_organisation;
            """,
        ),
        migrations.RunSQL(FINAL, "DROP FUNCTION reviews_step_is_final() CASCADE"),
    ]
