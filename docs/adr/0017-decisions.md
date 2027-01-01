# ADR 0017: A decision keeps a frozen copy, and its worth is worked out each time

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Months after an approval, somebody asks why a system was allowed. By then the vendor has changed the model, the owner has left and the system has another name. The answer has to be the same as on the day of the decision. At the same time, everyone must see that an old approval may no longer fit.

## Decision

- **An approver approves or rejects, with a reason.** Both are final and end the review. A mistake is corrected with a new review.
- **Nobody decides about their own system.** Neither the owner nor the person who sent the review can decide it. The service refuses it, and two check constraints in the database refuse it too.
- **An approval needs an end, an owner and the current description.** It lasts two years at most, and the form suggests one. If the system was described again after it was sent, the approver has to ask for changes. Rejecting is always possible.
- **The decision stores its basis as one JSON document:** the description, the assessment with its risks, the names of the people, the reason and the dates. It is a copy and not a set of links, so later changes can't reach it. A trigger refuses changes, and the server's account has no right to make any.
- **A fingerprint (SHA-256) of the basis is stored beside it.** The record page works it out again and warns if it differs.
- **What a decision is worth today is never stored.** `standing()` works it out from the date and the latest description: approved, changed, expired or rejected. So it can't be out of date, and no nightly job is needed.
- **The overview lists only what somebody has to act on.** Every line is a record and leads to it. There are no scores.

## Alternatives

- **Links to versions only.** Less data, but the record would depend on many tables staying readable, and names would change in it.
- **Withdrawing an approval automatically when the description changes.** A corrected typing error would stop a system. A person should judge that.
- **A status column on the system.** It would be wrong from the moment an approval ends until something updates it.

## Consequences

- **The fingerprint finds mistakes and clumsy changes, not a determined administrator of the database.** They could compute a new one. A printed copy with the old fingerprint would show it.
- **The record says that the EU AI Act level wasn't part of the decision.** When classification comes, the basis gets a new `format`.
- **A reviewer who is also an approver could edit an assessment and then approve it.** The plan allows it, and the audit log shows it.
- **Dates end at midnight UTC.** Organisations have no time zone of their own yet.
- **There are no conditions yet.** They come with safeguards, because a condition needs an owner and a date. Until then, an approver asks for changes. (Both are there now: see [ADR 0018](0018-eu-ai-act-level.md) and [ADR 0019](0019-safeguards-and-conditions.md).)
