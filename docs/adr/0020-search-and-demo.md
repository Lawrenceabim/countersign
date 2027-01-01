# ADR 0020: Searching the audit log, and a demo that only reads

- **Status:** Accepted
- **Date:** 2027-01-01

## Searching the audit log

- **The API searches the whole log** and not only the entries on the page. Each word has to match the name or address of a person, a stored value such as the name of a system, or the sentence that the page shows for the event. So "approved chat" works, although no such text is stored. `WORDS` in `backend/apps/audit/search.py` holds those sentences, and a test fails if an event is missing there.
- **Filters:** the kind of entry, and a period in whole days of the reader's own time zone.
- **Nobody sees more than before.** It is the same address with the same right, and the organisation is fixed before the search starts.
- **No search index.** PostgreSQL reads the entries of one organisation, which is fast for tens of thousands of them. With more, a trigram index is the next step.
- **Search words are part of the address of the request.** Our own log leaves them out, but the hosting provider's log may keep them for a short time.

## The demo

- **An invented insurance company with six AI systems,** each in a different situation. `backend/apps/demo/content.py` makes it with the same functions as the site, so it follows every rule and has a real audit log. The release creates it once and never touches it again.
- **All visitors share one account with the role of an auditor.** It has no password, so it can't be signed in to in any other way.
- **`CookieSession` refuses every change by that account,** whatever its role and whichever view it asks for. All requests pass there, so a new view can't forget it. A test tries every address with every method.
- **A visit starts with a click,** and never ends the session of somebody who is signed in. One network address can open it 20 times in 15 minutes.
- **Visits aren't in the audit log.** They would soon be all that it shows.

## Alternatives

- **A private copy for each visitor, where they can try everything.** More fun, but strangers could write anything on a public site, and the free database would fill up. It can come later with an expiry date.
- **Only screenshots.** Nobody could check that the product works.

## Consequences

- **The dates of the demo grow old.** The approvals end after 10 to 17 months, and a condition that waits today is overdue later. The demo then has to be made again.
- **The names of the demo are in the same database as real organisations.** The row policies keep them apart, as they do for everyone.
