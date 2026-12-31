from django.db import migrations

from apps.tenancy.rls import INVITATION, USER, keep_apart


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0001_initial")]

    operations = [
        # A person sees their own memberships, to choose an organisation.
        keep_apart("tenancy_membership", also_visible=f"user_id = {USER}"),
        # Someone with the link sees that one invitation.
        keep_apart("tenancy_invitation", also_visible=f"token_hash = {INVITATION}"),
        # Both also need the name of the organisation. The policies above apply in here too.
        keep_apart(
            "tenancy_organisation",
            column="id",
            also_visible=f"""
                EXISTS (SELECT 1 FROM tenancy_membership m
                        WHERE m.organisation_id = tenancy_organisation.id AND m.user_id = {USER})
                OR EXISTS (SELECT 1 FROM tenancy_invitation i
                           WHERE i.organisation_id = tenancy_organisation.id
                             AND i.token_hash = {INVITATION})
            """,
        ),
    ]
