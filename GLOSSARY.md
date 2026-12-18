# Factory console

A web page where people follow and steer agentic delivery: which **Features** exist, where each stands between idea and shipped, what its **Tickets** are doing, and what a human has to decide next.

## Language

**Project**:
One delivery effort the console follows, described by a **Project configuration**: the **Tracker** it reads, where its **Specs** live, and the repository its code lives in.
_Avoid_: Workspace, board

**Project configuration**:
The settings that describe a **Project**: its **Tracker** and how to reach it, where its **Specs** live, its repository, and how **Tracker** data maps to **Ticket statuses**.
_Avoid_: Settings, profile

**Tracker**:
The system where a **Project**'s **Features**, **Tickets** and **Questions** are recorded (Jira by default). The console reads and writes it but never owns that data.
_Avoid_: Ticket system, backlog tool

**Requirement**:
Something the product must do, stated before or apart from any **Feature**, that one or more **Specs** trace to.
_Avoid_: Need, demand

**Feature**:
A piece of product value delivered as a whole, with exactly one **Spec**. Identified by a short name that does not change when it moves between stores. In Jira it is represented by an Epic, but the console never calls it that.
_Avoid_: Epic, initiative

**Dependency**:
A **Feature** waiting for another **Feature** to reach a named stage: spec approved, breakdown approved, or shipped.
_Avoid_: Prerequisite, link

**Spec**:
The agreed description of what a **Feature** delivers, written from a conversation or extracted from existing code, existing documentation, or both. Approved by a human before it is split into **Tickets**.
_Avoid_: PRD, requirements document

**User story**:
One numbered behaviour inside a **Spec**, which **Tickets** trace to.
_Avoid_: Story (alone), use case

**Question**:
Something a human must answer before a **Feature** can move on. Open until it has an answer.
_Avoid_: Issue, blocker

**Ticket**:
One piece of work that belongs to a **Feature**, done by an agent or a human, which can block or be blocked by other **Tickets**.
_Avoid_: Unit, task, child issue

**Ticket status**:
Where a **Ticket** stands: one of the framework's triage states (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix), then in build, in review and done as seen in the repository.
_Avoid_: Column, state

**Feature status**:
Where a **Feature** stands, worked out from its **Questions**, **Spec** and **Tickets**: Needs info, Spec in progress, Spec awaiting approval, Breakdown awaiting approval, Ready, In build, In review or Shipped. Apart from this path it is **Dropped** or **Unknown**. **Blocked** is a mark beside the status, not one of the statuses.
_Avoid_: Stage, phase, state

**Blocked**:
The mark a **Feature** carries while a **Dependency** of it has not reached its stage. It stands beside the **Feature status**, does not replace it, and prevents nobody from doing anything.
_Avoid_: On hold, locked, waiting

**Dropped**:
The **Feature status** of a **Feature** that was given up in the **Tracker**. A Dropped Feature is shown apart and left out of all counts.
_Avoid_: Cancelled, abandoned, wontfix (a **Ticket status**)

**Unknown**:
The **Feature status** or **Ticket status** shown when a fact it is worked out from could not be read. It is never replaced by a guess.
_Avoid_: N/A, error, pending

**Project snapshot**:
Everything that is known about a **Project** at one moment, worked out from what its **Tracker**, the place where its **Specs** live and its repository say: every **Feature** with its **Feature status**, its **Tickets** and **Questions**, and every problem found on the way. It is never stored, and it is worked out again each time somebody looks.
_Avoid_: Cache, report, view
