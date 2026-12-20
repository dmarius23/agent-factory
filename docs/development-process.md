# The development process

How one Feature goes from an idea to shipped code: the framework's steps (mattpocock/skills), the status each step leaves, the approval points, and who is in charge. The statuses of a Feature are worked out by the tool from the Tracker, the Spec store and git; nobody types them. The statuses of a Ticket come from the framework's triage roles and from git.

```mermaid
flowchart TD
  classDef status fill:#fff,stroke:#0A2F5A,stroke-width:2px,color:#0A2F5A
  classDef gate fill:#FFF3E0,stroke:#FF9C38,stroke-width:3px,color:#0A2F5A
  classDef agent fill:#F1F1F1,stroke:#777,color:#222
  classDef code fill:#E6FAF9,stroke:#00C7BE,stroke-width:2px,color:#0A2F5A
  classDef input fill:#EEF3FA,stroke:#0A2F5A,stroke-dasharray:4 3,color:#0A2F5A

  subgraph IN["Where the Features come from (any one, or a mix)"]
    I1["A list you supply<br/>(estimate, backlog, wayfinder map)"]:::input
    I2["Legacy code and documents<br/>/coverage-check: agent lists entry points,<br/>proposes a Feature for each, SME confirms"]:::input
    I3["A new idea<br/>wayfinder and grill-with-docs<br/>with the Feature owner"]:::input
  end
  I1 --> FL
  I2 --> FL
  I3 --> FL
  FL["Feature list: one Epic per Feature"]:::status

  subgraph FEATURE["Level of a Feature (the Spec covers the whole Feature)"]
    S1["Feature: Spec in progress"]:::status
    S2["Feature: Spec awaiting approval"]:::status
    G1{{"APPROVAL POINT 1: Approve spec<br/>approves the Spec of the Feature<br/>Spec approvers (PO or SME)"}}:::gate
    S3["Feature: Breakdown awaiting approval"]:::status
    G2{{"APPROVAL POINT 2: Approve breakdown<br/>Breakdown approvers"}}:::gate
    S4["Feature: Ready"]:::status
    S5["Feature: Shipped"]:::status
  end
  FL --> S1
  S1 -->|"to-spec (new code) or extract-spec (legacy)<br/>agent writes, Feature owner decides"| S2
  S2 --> G1
  G1 -->|"Request changes"| S1
  G1 -->|"approved"| S3
  S3 -->|"to-tickets: agent writes the Tickets as Draft"| G2
  G2 -->|"approved"| S4

  subgraph TICKET["Level of a Ticket (one Ticket, one branch, one pull request)"]
    T0["Ticket: Draft"]:::status
    T1["Ticket: Ready for agent"]:::status
    T2["Ticket: In build"]:::status
    T3["Ticket: In Review"]:::status
    G3{{"APPROVAL POINT 3: human review and merge<br/>the reviewer"}}:::gate
    T4["Ticket: Done"]:::status
  end
  S4 -->|"triage (Ticket mover)"| T1
  T0 -.-> T1
  T1 -->|"implement-spec: implementer agent, tdd writes the tests first"| T2
  T2 -->|"pull request opened"| T3
  T3 --> G3
  G3 -->|"changes requested"| T2
  G3 -->|"merged to main"| T4
  T4 -->|"every Ticket Done"| S5

  subgraph AG["Agents (framework skills)"]
    A1["extract-spec: Spec from legacy code"]:::agent
    A2["tdd: test cases, red then green"]:::agent
    A3["code-review: Standards agent and Spec agent<br/>run in parallel on the branch"]:::agent
    A4["pr: writes the pull request body"]:::agent
  end
  A1 -.-> S2
  A2 -.-> T2
  A3 -.-> T3
  A4 -.-> T3

  subgraph CK["Code checks of agent-factory (rules, no judgement; run by check and in CI)"]
    C1["Spec check: IDs, Source and Evidence lines,<br/>Area line, Traces to targets exist"]:::code
    C2["Coverage check: every legacy entry point<br/>is covered by a User story"]:::code
    C3["Breakdown check: every Ticket traces to a User story<br/>of its Feature, blockers have no circle"]:::code
    C4["Commit check: branch, commit and pull request title<br/>cite a Ticket ID that exists"]:::code
    C5["Drift check: code changed without its Spec<br/>and not accepted"]:::code
    C6["Sync: Jira follows git after every merge,<br/>flags Ticket and Epic that disagree with git"]:::code
  end
  C1 -.-> S2
  C2 -.-> S2
  C3 -.-> G2
  C4 -.-> T3
  C5 -.-> S5
  C6 -.-> T4

  Q["Question in any step: the assignee answers,<br/>the Feature shows Needs info until then"]:::code -.-> S1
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

The approval points are the three orange hexagons. Approvals are recorded by who moved the Epic in the Tracker, or who approved the pull request, never by the tool.

## What is checked by code and what by agents

| Kind | What | Where it acts |
| --- | --- | --- |
| Code (rules) | Spec check, Coverage check, Breakdown check, Commit check, Drift check, Sync | `agent-factory check`, the dashboard Problems view and CI |
| Agents (framework skills) | extract-spec, tdd, code-review (Standards and Spec), pr | inside the steps, never an approval |
| Humans | the three approval points, Questions, confirming an inventory | Tracker, pull request |

An agent can write and review, but only a person approves. There is no separate agent for test cases or for analysing a pull request: the test cases come from `tdd` inside the implementer, and the pull request is analysed by `code-review` (Standards and Spec). The Breakdown check covers a Ticket that traces to a missing User story or no User story; a User story that no Ticket traces is not yet reported.
