from django.db import migrations

from apps.tenancy.rls import keep_apart

SAME_ORGANISATION = """
    ALTER TABLE reviews_classification ADD CONSTRAINT classification_submission_same_review
        FOREIGN KEY (organisation_id, review_id, submission_id)
        REFERENCES reviews_step (organisation_id, review_id, id);
"""

# The server's account has no right to do this anyway. The trigger stops the owner too.
FINAL = """
    CREATE FUNCTION reviews_classification_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        RAISE EXCEPTION 'A classification is final: % refused', TG_OP
            USING ERRCODE = 'insufficient_privilege';
    END $$;
    CREATE TRIGGER classification_no_change BEFORE UPDATE OR DELETE ON reviews_classification
        FOR EACH STATEMENT EXECUTE FUNCTION reviews_classification_is_final();
"""


class Migration(migrations.Migration):
    dependencies = [("reviews", "0005_classification")]

    operations = [
        keep_apart("reviews_classification"),
        migrations.RunSQL(
            SAME_ORGANISATION,
            "ALTER TABLE reviews_classification"
            " DROP CONSTRAINT classification_submission_same_review",
        ),
        migrations.RunSQL(FINAL, "DROP FUNCTION reviews_classification_is_final() CASCADE"),
    ]
