# Put Countersign online

The site and the API run on [Vercel](https://vercel.com), the database on [Neon](https://neon.com). Both free plans work without a payment card, so nothing here can send a bill. [ADR 0014](adr/0014-free-hosting.md) explains the choice.

## Before you start

Only use test data. The free Vercel plan is for personal, non-commercial use, and the free database keeps its history for only 6 hours.

You need two random passwords, both of letters and digits only and at least 40 characters long. Use a password manager, or run `openssl rand -hex 32` twice. Call them **app password** and **secret key**. Never put them in a file of this repository or in a chat.

## 1. The database

1. Create a Neon account and a project with Postgres 17 in the region **AWS Europe (Frankfurt)**. Leave Neon Auth off.
2. Open **Connect**, choose the role `neondb_owner` and the database `neondb`, and turn **Connection pooling** off.
3. Note the host, which looks like `ep-….eu-central-1.aws.neon.tech` and has no `-pooler` in it, and the password.

## 2. The secrets for releases

On GitHub, open the repository's **Settings → Secrets and variables → Actions** and add three repository secrets:

| Name | Value |
| --- | --- |
| `DATABASE_HOST` | The host from step 1 |
| `DATABASE_OWNER_PASSWORD` | The password from step 1 |
| `DATABASE_APP_PASSWORD` | Your app password |

Then open **Actions → Release → Run workflow**. It creates the tables and the restricted account. Wait until it is green.

## 3. The site

1. On Vercel, choose the **Hobby** plan, then **Add New → Project** and import this repository.
2. Leave the root directory as it is. If it asks for a framework preset, choose **Services**.
3. Add these environment variables for **Production**:

   | Name | Value |
   | --- | --- |
   | `DJANGO_SECRET_KEY` | Your secret key |
   | `POSTGRES_HOST` | The host from step 1 |
   | `POSTGRES_DB` | `neondb` |
   | `POSTGRES_USER` | `countersign_app` |
   | `POSTGRES_PASSWORD` | Your app password, **not** the one from Neon |

4. Press **Deploy**. Open the site. The bottom of the page says whether the API and the database are running.

The owner's password never goes to Vercel. If you enter it there by mistake, the build stops and says so.

## 4. Later releases

1. On Vercel, open the project's **Settings → Git → Deploy Hooks** and create one for the branch `main`.
2. Save its address on GitHub as a fourth secret, `VERCEL_DEPLOY_HOOK`. Anyone who has this address can start a deployment.

From now on, each merge into `main` goes online by itself once CI has passed: first the database, then the site.

## 5. Your account

Open **Actions → Create an organisation → Run workflow**. Enter a name, your email address and the site's address. The last step of the run shows an invitation link, which works once and for 7 days. Open it and choose your password.

Everyone who can read the repository can see that link, so this only runs while the repository is **private**. Delete the run before you make the repository public. If it has expired, run the workflow again. The empty organisation of the first try is visible to nobody.

## If someone forgets their password

Only you can help them, because you run the database. First make sure that the request really comes from them, for example with a call. Then open the **SQL Editor** of your project on Neon and run this, with their email address and your site's address:

```sql
SELECT password_reset_link('mara@example.com', 'https://countersign.example.com');
```

The answer is a link. Send it to them privately, or open it yourself if it is your own account. It works once, for one hour, and a new link replaces the old one. After it is used, the person is signed out everywhere, and the audit log of each of their organisations shows it. Never put the link in a chat, an issue or a workflow.

## If something is wrong

| What you see | Likely cause |
| --- | --- |
| The Vercel build says that the account "can see every organisation" | `POSTGRES_USER` or `POSTGRES_PASSWORD` is the owner's |
| The Vercel build says "password authentication failed" | The app password differs between GitHub and Vercel, or step 2 hasn't run |
| The page opens, but the API answers 400 | **Enable access to System Environment Variables** is off in the Vercel project's environment variables |
| The first page after a pause is slow | The database was asleep. This is normal on the free plan |
| Vercel doesn't build after a merge | `VERCEL_DEPLOY_HOOK` is missing. See the Release run |

To go back to an earlier version of the site, use **Instant Rollback** on Vercel. It doesn't change the database.
