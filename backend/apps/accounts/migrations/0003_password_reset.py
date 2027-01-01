import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

# The one way to make a reset link. It runs with the rights of whoever calls it, and only the owner
# of the tables may add a row. The secret is made in here and only its hash is kept, so nobody has
# to type one. 244 of its bits are random.
LINK = """
CREATE FUNCTION password_reset_link(email text, site text) RETURNS text
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    account uuid;
BEGIN
    IF site !~ '^(https://|http://localhost)' THEN
        RAISE EXCEPTION 'The address of the site must start with https://';
    END IF;
    SELECT u.id INTO account FROM accounts_user u
    WHERE u.email = lower(trim(password_reset_link.email)) AND u.is_active AND NOT u.is_demo;
    IF account IS NULL THEN
        RAISE EXCEPTION 'No open account has this email address';
    END IF;
    INSERT INTO accounts_passwordreset (user_id, token_hash, expires_at)
    VALUES (
        account,
        encode(sha256(convert_to(secret, 'UTF8')), 'hex'),
        now() + interval '1 hour'
    )
    ON CONFLICT (user_id) DO UPDATE
    SET token_hash = excluded.token_hash, expires_at = excluded.expires_at;
    RETURN rtrim(site, '/') || '/reset-password#' || secret;
END
$$;
REVOKE ALL ON FUNCTION password_reset_link(text, text) FROM PUBLIC;
"""


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_demo")]

    operations = [
        migrations.CreateModel(
            name="PasswordReset",
            fields=[
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        primary_key=True,
                        related_name="+",
                        serialize=False,
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                ("token_hash", models.CharField(max_length=64, unique=True)),
                ("expires_at", models.DateTimeField()),
            ],
        ),
        migrations.RunSQL(LINK, "DROP FUNCTION password_reset_link(text, text)"),
    ]
