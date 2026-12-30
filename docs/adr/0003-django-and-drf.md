# ADR 0003: Use Django and Django REST Framework

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

The product is relational and full of rules: reviews, permissions, frozen decisions and an audit log written in the same transaction. It makes almost no slow calls to other services.

## Options

| Option | For | Against |
| --- | --- | --- |
| Django 5.2 with DRF | Models, constraints, migrations, sessions and CSRF protection included; DocuMind's tenancy module can be adapted | The second Django project in the portfolio |
| FastAPI with SQLAlchemy | Pleasant typing; strong for many slow outside calls; used in EvalForge | Sessions, CSRF and tenancy would be written again |

## Decision

Use Django 5.2, the long-term support line, with Django REST Framework and drf-spectacular. Keep the code as one modular application. Business rules live in services, not in views or serializers.

## Consequences

- Row-level security and tenant context start from code that already has tests.
- DocuMind's database role may update and delete every table. That must change here, because audit events and decisions are append-only.
- Django has no built-in foreign key across two columns, so tenant-safe references are added with SQL in migrations.
- Django admin stays off in production, because it would bypass the services and their audit events.

## Revisit when

The product needs many concurrent calls to outside services.
