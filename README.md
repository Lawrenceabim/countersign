<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-on-dark.svg" />
  <img src="docs/brand/logo-on-light.svg" alt="" width="64" />
</picture>

# Countersign

Decide which AI systems your organisation may use, on what conditions, and prove later why.

Countersign is for organisations that **use** AI systems, mostly bought from vendors. It keeps a
register of those systems, helps to classify them under the EU AI Act, links safeguards to evidence, and
records who approved what and on which facts. When the system changes, it shows which
approvals are affected.

![The start page: Lady Justice holds a sword and scales in a dark hall](docs/brand/start-page.jpg)

**[Look around in the demo](https://countersign-mocha-beta.vercel.app/demo).**
It needs no account. Everything in it is invented, and nobody can change it.

| What needs attention | Which rules apply, and why | What was decided, for the files |
| --- | --- | --- |
| ![The overview lists open reviews, conditions and systems in use without an approval](docs/screens/overview.jpg) | ![A review shows the level under the EU AI Act as a stack of stones](docs/screens/review.jpg) | ![A decision record that looks like paper, with its conditions](docs/screens/decision-record.jpg) |

**Status: version 1.0.** The start page, accounts, organisations with members and roles, an
audit log with search, the register of AI systems, written reviews, the EU AI Act level, safeguards with links to
evidence, decisions with conditions and a printable record, and the overview run today.
Uploaded files, incidents and emails do not exist yet. Countersign does not give legal advice, does
not certify compliance and does not monitor AI models in production.

## Run it

You need [Docker](https://docs.docker.com/get-docker/), and ports 3000 and 5432 free.

```sh
git clone https://github.com/Lawrenceabim/countersign
cd countersign
docker compose up --build
```

Open <http://localhost:3000>. The bottom of the page says whether the API and database are running.

There is no public sign-up. From a second terminal, create an account and an organisation that it runs.
The first command asks for a password of at least 12 characters.

```sh
docker compose exec api python manage.py create_account you@example.com "Your Name"
docker compose exec api python manage.py create_organisation "Your Organisation" you@example.com
```

Sign in at <http://localhost:3000/organisations>. Everyone else joins with an invitation link that you create on
the members page. Countersign doesn't send emails yet, so you pass the link on yourself.

If someone forgets their password, make a link with which they choose a new one:

```sh
docker compose exec db psql -U countersign -c \
  "SELECT password_reset_link('you@example.com', 'http://localhost:3000')"
```

Stop with `Ctrl+C`. `docker compose down --volumes` also deletes the local data.

## Work on the code

You need [uv](https://docs.astral.sh/uv/) and Node.js 22 or newer. If Docker is running the whole
stack, stop it first, because both use port 3000.

```sh
docker compose up -d db
docker compose run --rm --build prepare   # again after each new migration

# API, in one terminal
cd backend
export DJANGO_DEBUG=true
uv run python manage.py runserver

# Site, in another
cd frontend
npm ci
npm run dev
```

After a change to what the API accepts or answers, update its description and the site's types:

```sh
cd backend && uv run python manage.py spectacular --file openapi.yaml --validate --fail-on-warn
cd ../frontend && npm run types
```

Checks, the same as those that run on every pull request:

```sh
cd backend
export DJANGO_DEBUG=true
uv run ruff check . && uv run ruff format --check . && uv run mypy . && uv run pytest

cd frontend
npm run check && npm test && npm run build
```

## Put it online

[docs/hosting.md](docs/hosting.md) puts Countersign on the free plans of Vercel and Neon, for test data only.

## How it fits together

| Part | Folder | Notes |
| --- | --- | --- |
| Site | `frontend/` | React and TypeScript. nginx serves it and passes `/api/` on to the API. |
| 3D scenes | `frontend/src/scene/` | Three.js. Three scenes share `stage.ts` and `courtroom.ts`. Each has a timeline that is tested, such as `risk-story.ts`, and a file that draws it, such as `risks.ts`. |
| Figures and pictures | `sculpture/`, `frontend/src/art/` | Python scripts that make Lady Justice and the android, and a script that takes still pictures of the scenes for the other pages. The site doesn't need the scripts. See [ADR 0021](docs/adr/0021-pictures-on-working-pages.md). |
| Addresses and menu | `frontend/src/pages/routes.tsx`, `frontend/src/components/Layout.tsx` | React Router. To add a page inside an organisation, add it to both files. |
| Types of the API | `backend/openapi.yaml`, `frontend/src/api/schema.ts` | Made from the code. See [ADR 0013](docs/adr/0013-types-from-the-api.md). |
| API | `backend/` | Django. Settings come from environment variables, and a bad value stops the server at startup. |
| Accounts | `backend/apps/accounts/` | Sessions, password rules and the limits on guessing. See [ADR 0007](docs/adr/0007-sessions-and-sign-in.md), and [ADR 0022](docs/adr/0022-reset-links.md) for forgotten passwords. |
| Organisations | `backend/apps/tenancy/` | Members and invitations. Every rule about who may do what is in `permissions.py`. See [ADR 0009](docs/adr/0009-organisations-and-roles.md). |
| AI systems | `backend/apps/registry/` | The register. Each description is a version that nobody can change later. See [ADR 0015](docs/adr/0015-register-and-versions.md). |
| Reviews | `backend/apps/reviews/` | The written assessment with its risks, and who sent it or sent it back. `MOVES` in `services.py` says what is possible when. See [ADR 0016](docs/adr/0016-reviews.md). Decisions keep a frozen copy of what they rest on. See [ADR 0017](docs/adr/0017-decisions.md). |
| EU AI Act and safeguards | `backend/apps/classification/` | The questions, the rules that suggest a level and the list of safeguards. Plain Python without a database, so that tests can try every rule. See [ADR 0018](docs/adr/0018-eu-ai-act-level.md) and [ADR 0019](docs/adr/0019-safeguards-and-conditions.md). |
| Demo | `backend/apps/demo/` | The invented organisation that visitors can look around in. See [ADR 0020](docs/adr/0020-search-and-demo.md). |
| Audit log | `backend/apps/audit/` | Who did what, saved together with the change. The database refuses to edit or delete it. See [ADR 0011](docs/adr/0011-audit-log.md). |
| Errors and logs | `backend/apps/core/` | Every error has the same form and a request number, which is also in the server log and the audit log. `logs.py` decides what a log line may contain. See [ADR 0012](docs/adr/0012-errors-and-logs.md). |
| Hosting | `vercel.json`, `.github/workflows/release.yml` | Vercel and Neon. After CI passes on `main`, the database is updated first and then the code. See [ADR 0014](docs/adr/0014-free-hosting.md). |
| Database | | PostgreSQL 17. Row-level security keeps organisations apart even if the API forgets to. The API's own account is restricted by the list in `backend/apps/core/database.py`. See [ADR 0010](docs/adr/0010-row-level-security.md). |

The site works without the 3D scenes. People who ask their device for less motion see still pictures,
and a browser without WebGL shows the page alone.

The reasons behind the main choices are in [docs/adr](docs/adr).

## What comes next

Version 1.1: uploaded files, incidents, a coverage report for the EU AI Act and the NIST AI RMF, CSV export, emails.
