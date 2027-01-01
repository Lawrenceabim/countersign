# ADR 0019: Safeguards follow from the level, and a gap needs a condition

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

A level under the EU AI Act says which duties apply, but not whether anyone does something about them. An approver has to see what is in place, which document shows it, and what is still missing. And a gap that somebody accepts "for now" is easily forgotten.

## Decision

- **A list of 17 safeguards in code,** in `backend/apps/classification/controls.py`. Most belong to a duty of the EU AI Act, so the answers decide which ones are asked for. Three are asked for every system. They come from the NIST AI Risk Management Framework, which is voluntary, and the page says so.
- **"Helps address" is the strongest claim.** Which safeguard belongs to which text is our own reading. Countersign never says "compliant".
- **The owner gives each one a status:** in place, planned, missing or not needed. "Not needed" wants a reason. A review can't be sent while one is empty, but a gap is a valid answer.
- **The empty ones can be filled in on one page with one save,** because a high-risk system has 13. Nothing is chosen beforehand and there is no button for all of them: each status is a statement of the owner, and the audit log has an entry for each. Evidence comes afterwards, one by one.
- **Evidence is a link with a name,** to http or https only, because other people click on it. "In place" without a link is allowed and is shown to everyone as "No evidence provided".
- **An unclear level asks for as much as high risk.** If a reviewer confirms a stricter level than the rules suggested, the approval has to wait until the owner has filled in the rest.
- **An approval needs a condition for each gap:** what has to happen, who does it and until when. The approver can add others. They are part of the frozen record.
- **The responsible person or a reviewer records that a condition is met,** once, with a note. A trigger in the database refuses every other change.
- **An overdue condition opens the approval again.** `standing()` works that out each time, like an expired approval. The overview lists every open condition.
- **A second review starts with a copy of the last one,** so that the owner only changes what is different. The old one stays as it was.

## Alternatives

- **Uploaded files.** They show exactly what somebody saw, but they need storage, a check of each file and a rule for deletion. They are planned for version 1.1.
- **A table with one row per safeguard.** The answers are always read and saved together with the review, and its revision already protects them. So they are one JSON field, like the answers about the EU AI Act.
- **Safeguards of the system instead of the review.** Then an approved record would depend on something that changes later.

## Consequences

- **A linked document can change or disappear.** The form asks for a link to one fixed version, but Countersign can't check that. The record keeps the address and the name.
- **Nobody confirms that a condition was really met.** The page says "recorded as done by", with the name, and not more.
- **An organisation can't add its own safeguards yet.** The note of a risk and extra conditions cover some of that.
- **If a condition is never met, the approval stays open and isn't withdrawn.** A person has to decide that in a new review.
