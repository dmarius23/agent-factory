---
# The name the Tracker uses for each of the eight Ticket statuses.
ticket-statuses:
  needs-triage: Draft
  needs-info: Needs info
  ready-for-agent: Ready for agent
  ready-for-human: Ready for human
  wontfix: Won't Do
  in-build: In build
  in-review: In Review
  done: Done
# The name the Tracker uses for each status of a Question.
question-statuses:
  open: Open
  answered: Answered
  closed: Closed
---

# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `Draft`              | Maintainer needs to evaluate this issue  |
| `needs-info`               | `Needs info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `Ready for agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `Ready for human`    | Requires human implementation            |
| `wontfix`                  | `Won't Do`           | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.
