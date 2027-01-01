from django.db import migrations

from apps.tenancy.rls import keep_apart

SAME_ORGANISATION = """
    ALTER TABLE reviews_condition ADD CONSTRAINT condition_decision_same_organisation
        FOREIGN KEY (organisation_id, decision_id)
        REFERENCES reviews_decision (organisation_id, id);
"""

# What somebody has to do is part of the decision. Only that it was done can be added, once.
ONCE = """
    CREATE FUNCTION reviews_condition_is_done_once() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF TG_OP = 'UPDATE' AND OLD.done_at IS NULL
            AND (NEW.id, NEW.organisation_id, NEW.created_at, NEW.decision_id, NEW.control,
                 NEW.text, NEW.person_id, NEW.due)
            IS NOT DISTINCT FROM
                (OLD.id, OLD.organisation_id, OLD.created_at, OLD.decision_id, OLD.control,
                 OLD.text, OLD.person_id, OLD.due)
        THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'A condition is final: % refused', TG_OP
            USING ERRCODE = 'insufficient_privilege';
    END $$;
    CREATE TRIGGER condition_done_once BEFORE UPDATE OR DELETE ON reviews_condition
        FOR EACH ROW EXECUTE FUNCTION reviews_condition_is_done_once();
"""


class Migration(migrations.Migration):
    dependencies = [("reviews", "0007_safeguards_and_conditions")]

    operations = [
        keep_apart("reviews_condition"),
        migrations.RunSQL(
            SAME_ORGANISATION,
            "ALTER TABLE reviews_condition DROP CONSTRAINT condition_decision_same_organisation",
        ),
        migrations.RunSQL(ONCE, "DROP FUNCTION reviews_condition_is_done_once() CASCADE"),
    ]
