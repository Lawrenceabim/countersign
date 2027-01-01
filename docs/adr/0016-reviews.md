# ADR 0016: A review is sent, and each submission keeps a copy

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Before somebody decides about a system, its owner has to write down why it is needed and what could go wrong, and a second person has to read that. While they read, the text must not change. If they send it back, it must stay clear what they had read.

## Decision

- **Four states:** draft, in review, changes requested, withdrawn. Approvals will add "decided". The state says where the paperwork is, and never that a system may be used. That stays separate from the stage of the system.
- **One table, `MOVES`, says which step needs which right in which state.** The API checks with it, and the site shows buttons from it.

| Step | Who | When |
| --- | --- | --- |
| Start, edit, withdraw | The owner or a reviewer | While it is being written |
| Send | The owner only | While it is being written |
| Ask for changes | A reviewer or an approver, with a reason | In review |

- **Approvers can ask for changes, too.** The plan gave this to reviewers only. Without it, an approver could only reject something that is almost good enough.
- **The assessment is four questions and a list of risks.** Each risk names a harm, who would suffer it, how bad it would be for them, and what is done about it. All questions and one risk are needed before sending. "Nobody has tested it" is a fine answer, and a risk without a treatment is shown as such.
- **Sending saves a copy.** A `Step` holds who sent it, when, the version of the description and the whole assessment. The database refuses to change or delete a step. The decision will use this copy.
- **Every change gives the review a new revision, and each request says which one it is based on.** An old one gets 409. Sending also names the version of the description, so nobody sends a description that they haven't seen.
- **The site sorts out harmless conflicts itself.** If a colleague added a risk while somebody wrote an answer, the answer is sent again. Only if both changed the same words does the person see the other text and choose. Sending, returning and withdrawing are never repeated automatically.
- **One open review for each system,** also enforced by an index.

## Alternatives

- **A copy only when somebody decides.** Simpler, but what was sent back would be lost, and with it the reason for the change.
- **Locking the description during a review.** But the vendor can change the model on any day, and the register has to show what is true. The review shows that it is about an older version.
- **A likelihood for each risk and a score.** Early numbers are guesses, and a product of two guesses looks more exact than it is.

## Consequences

- **The severity scale is our own.** It isn't a level of the EU AI Act. Classification comes later.
- **A question that changes its meaning needs a new name in `ANSWERS`.** Saved answers belong to the old question.
- **If the owner leaves during a review, it stays open.** It can be sent again only after the system has a new owner.
- The audit log names the parts that changed and never repeats the text.
