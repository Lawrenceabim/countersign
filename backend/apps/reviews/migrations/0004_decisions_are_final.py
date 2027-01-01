from django.db import migrations

from apps.tenancy.rls import keep_apart

SAME_ORGANISATION = """
    ALTER TABLE reviews_decision ADD CONSTRAINT decision_review_same_organisation
        FOREIGN KEY (organisation_id, review_id)
        REFERENCES reviews_review (organisation_id, id);
    ALTER TABLE reviews_decision ADD CONSTRAINT decision_submission_same_review
        FOREIGN KEY (organisation_id, review_id, submission_id)
        REFERENCES reviews_step (organisation_id, review_id, id);
"""

# The server's account has no right to do this anyway. The trigger stops the owner too.
FINAL = """
    CREATE FUNCTION reviews_decision_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        RAISE EXCEPTION 'A decision is final: % refused', TG_OP
            USING ERRCODE = 'insufficient_privilege';
    END $$;
    CREATE TRIGGER decision_no_change BEFORE UPDATE OR DELETE ON reviews_decision
        FOR EACH STATEMENT EXECUTE FUNCTION reviews_decision_is_final();
"""


class Migration(migrations.Migration):
    dependencies = [("reviews", "0003_decisions")]

    operations = [
        keep_apart("reviews_decision"),
        migrations.RunSQL(
            SAME_ORGANISATION,
            """
            ALTER TABLE reviews_decision DROP CONSTRAINT decision_submission_same_review;
            ALTER TABLE reviews_decision DROP CONSTRAINT decision_review_same_organisation;
            """,
        ),
        migrations.RunSQL(FINAL, "DROP FUNCTION reviews_decision_is_final() CASCADE"),
    ]
