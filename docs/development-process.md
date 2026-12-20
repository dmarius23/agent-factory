# The development process

How one Feature goes from an idea to shipped code: the framework's steps (mattpocock/skills), the status each step leaves, the approval points, and who is in charge. The statuses of a Feature are worked out by the tool from the Tracker, the Spec store and git; nobody types them. The statuses of a Ticket come from the framework's triage roles and from git.

```mermaid
flowchart TD
  classDef status fill:#fff,stroke:#0A2F5A,stroke-width:2px,color:#0A2F5A
  classDef gate fill:#FFF3E0,stroke:#FF9C38,stroke-width:3px,color:#0A2F5A
  classDef side fill:#E6FAF9,stroke:#00C7BE,color:#0A2F5A

  A["Idea or legacy area"] -->|"wayfinder, grill-with-docs<br/>Feature owner"| S1
  S1["Spec in progress"]:::status
  S1 -->|"to-spec, or extract-spec for legacy code<br/>Feature owner, agent"| S2
  S2["Spec awaiting approval"]:::status
  S2 --> G1{{"APPROVAL POINT 1<br/>Approve spec<br/>Spec approvers: PO or SME"}}:::gate
  G1 -->|"Request changes"| S1
  G1 -->|"approved"| S3
  S3["Breakdown awaiting approval"]:::status
  S3 -->|"to-tickets: Tickets written as Draft<br/>Feature owner, agent"| G2
  G2{{"APPROVAL POINT 2<br/>Approve breakdown<br/>Breakdown approvers"}}:::gate
  G2 -->|"approved"| S4
  S4["Ready"]:::status
  S4 -->|"triage: Draft to Ready for agent or Ready for human<br/>Ticket mover"| T1
  T1["Ticket: Ready for agent"]:::status
  T1 -->|"implement-spec: branch cites the Ticket ID<br/>agent"| T2
  T2["Ticket: In build"]:::status
  T2 -->|"pull request opened, code-review (Standards and Spec)<br/>agent"| T3
  T3["Ticket: In Review"]:::status
  T3 --> G3{{"APPROVAL POINT 3<br/>Human review and merge<br/>reviewer"}}:::gate
  G3 -->|"changes requested"| T2
  G3 -->|"merged to main"| T4
  T4["Ticket: Done"]:::status
  T4 -->|"every Ticket Done"| S5
  S5["Feature: Shipped"]:::status

  Q["Question raised in any step<br/>assignee answers"]:::side -.-> NI["Feature: Needs info"]:::side
  NI -.->|"answered"| S1
  DR["Drift mark: code changed without its Spec<br/>owner decides"]:::side -.-> S5
  SY["agent-factory sync: Jira follows git, after every merge"]:::side -.-> T4
```

## Statuses

| Level | Status | Set by | Meaning |
| --- | --- | --- | --- |
| Feature | Needs info | the tool | An open Question and the Spec is not approved |
| Feature | Spec in progress | the tool | No Spec yet, or not submitted |
| Feature | Spec awaiting approval | the tool, from the Spec | Submitted, waits for the Spec approvers |
| Feature | Breakdown awaiting approval | the tool | Spec approved, Tickets not approved |
| Feature | Ready | the tool | Breakdown approved, no Ticket started |
| Feature | In build, In review, Shipped | git | From the Ticket statuses of the Feature |
| Feature | Dropped | the Tracker | The Epic is at Won't Do |
| Ticket | Draft, Needs info, Ready for agent, Ready for human, Won't Do | triage (Tracker) | The framework's five roles |
| Ticket | In build, In Review, Done | git | A branch, a pull request or a commit on main cites the Ticket ID |
| Question | Open, Answered, Closed | the Tracker | Tracked so a Feature can show Needs info |

## Who is in charge

| Step | In charge |
| --- | --- |
| Charting, decisions, writing the Spec | Feature owner (with agents) |
| Approve spec | Spec approvers in `docs/agents/agent-factory.md` |
| Approve breakdown | Breakdown approvers in the same file |
| Moving a Ticket between statuses | Ticket movers in the same file; git moves the build statuses |
| Building a Ticket | An agent, in its own branch and pull request |
| Review and merge | The reviewer of the pull request |
| Open Questions | The person the Question is assigned to |

The approval points are the three diamonds. Approvals are recorded by who moved the Epic in the Tracker, or who approved the pull request, never by the tool.
