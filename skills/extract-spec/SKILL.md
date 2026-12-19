---
name: extract-spec
description: "Use in a project that replaces a legacy system, to write the Spec of one existing Feature from the legacy code, the old documents or both. The Spec says where it came from, gives every User story its evidence, and is submitted for approval by a person."
disable-model-invocation: true
---

# Extract Spec

Write the **Spec** of one **Feature** from what the old system left behind: its code, its documents, or both. The result is an **extracted Spec**: the same template as a written one, so that a product owner or SME reads it, changes it and approves it in the way they already know. Three things make it approvable: the Spec says what it was extracted from, every User story names the place it came from, and nothing in it is an improvement.

This is a prompt-driven skill. Ask, read, show the plan, raise Questions, write, submit, report. One run extracts one Feature. A Feature without a Spec gets the **first run**, steps 1 to 8. A Feature that has a Spec gets the **second run**, which updates that Spec after its Questions are answered; it is the section after step 8. Three rules hold in every step:

- **Describe today.** Write what the system does now, as its users experience it. Redesign and improvement are the product owner's, made in the Spec after it is written.
- **Evidence for every claim.** Each User story points at the file or the section of a document it came from. The `Evidence:` line is a pointer for the reviewer, not a map of classes.
- **Questions, not choices.** Where the code and a document disagree, or a rule's purpose stays unclear, the person who knows decides. Raise a Question (step 5) and leave the choice to the person who answers, also when one version seems obvious.

## Process

### 1. Explore

Ask the person for the **short name of the Feature**, as the Tracker holds it, unless they gave it already. Then read what the project holds now:

- **The conventions**: `docs/agents/agent-factory.md` for the IDs, the lines and where the Spec store keeps a Spec, and `docs/agents/issue-tracker.md` for the Tracker, the Spec store and how to read and write them.
- **The Feature**: the Feature record in the Tracker, found by the short name. Read its title and its owner. When no Feature record has that short name, stop and say so. Never create a Feature: how the legacy system is split into Features is decided on the application-level map.
- **Whether it has a Spec**: look in the place of the Spec store. When the Feature has a Spec, this is a second run: tell the person where the Spec is and skip to the section "Second run". The short name is all it needs.
- **The inventory**, when the project has one: the `spec-store.inventory-page` key (Confluence) or the `spec-store.inventory-file` key (repository files) in `docs/agents/issue-tracker.md`. Read the rows that belong to this Feature.

Done when you have the Feature record or know that it does not exist, and know whether the Feature has a Spec (second run) or not (first run) and whether the project has an inventory.

### 2. Ask

Ask for these, in one message, and only when the person gave neither the code nor the documents:

- **The legacy code that belongs to it**: paths of a folder of this repository, or of another repository by its path or address. The code is read where it is and is never copied into this project. When the project has an inventory, the person may give the legacy code as entry points instead of paths: read the files in the Where in the code column of those entry points, and start from them.
- **The documents that belong to it**: files or links you can read.

Code only, documents only or both are accepted; at least one is needed. When the person gave at least one of them, do not ask for the other, and do not guess what to read. Then open every input. Done when each input is either read or named as one you could not read, with the reason, and at least one input is read. When none can be read, stop and say so.

### 3. Read

Size the inputs before you read any of them in full: count the files, the pages or sections of each document, and the entry points of the inventory that belong to them. **Stop for size** (the last section) when one of two cases holds:

- you cannot read all the code and all the documents you were given, in full, within this one session;
- what you were given clearly covers separate functions: the inventory assigns its entry points to more than one Feature, or the parts of the code and the documents share no data, role or flow with each other.

Otherwise read the inputs in full. Note the commit of each repository you read, with `git rev-parse --short HEAD` in it, and the version or date of each document.

Search by what runs: the registration of routes, the scheduler and its job list, the menu definitions, the report catalogue and the command table, then every file they point to. Take in the behaviour that no screen shows: scheduled jobs, messages that are sent, exchanges with other systems and what is logged.

Keep for each fact three things: what the system does, the exact values involved (limits, rates, rounding, deadlines, thresholds, times, spellings of messages), and the file or the section of the document where you found it. Keep the code in the given paths that you read and found to be dead or a technical leftover, with its place.

A **finding** is a place that fits one of three cases. Keep one for each, with the two versions side by side, each with its exact words and its place:

- the code and a document contradict each other;
- a document describes behaviour the code does not have, after you searched the given paths for where it could live;
- the purpose of a rule cannot be worked out from the code or the documents.

Done when all of these hold:

- every file in the given paths is behind a fact you kept or on your list of code left out;
- every section of every document is read;
- every document statement is checked against the code, so that each disagreement is among your findings.

### 4. Plan the Spec

Group the facts into User stories, in the usual form `As a <role>, I want <what the system does>, so that <benefit>`.

- **Role**: the roles of the old system, such as clerk or accountant, with what each may do. A scheduled job acts for the role that depends on its result.
- **Plain language**: the User story says what the system does for its users, with no class, method or table names.
- **Exact values**: a business rule carries its exact numbers in the User story.
- **Today**: a User story states current behaviour, including the awkward. It adds and removes nothing.
- **One behaviour each**: a User story has one behaviour a reviewer can accept or reject.
- **Numbers**: `S1`, `S2` and so on, in the order a reader meets them.

When the project has an inventory, give each User story a `Traces to: legacy:<entry point>` line for the entry points it covers, with each name spelled exactly as the inventory spells them, and list the entry points assigned to this Feature that no User story covers. When the project has no inventory, add no `Traces to: legacy:` line and say nothing about coverage.

A User story that touches a finding is **open**: write what the code does today, or what the document says when there is no code. Mark it open in the list with the finding it waits for.

Offer to show the person the list of User stories, one line each, with the `Source:` line you will write, the findings and the list of code you will leave out. Take corrections when they come, but do not block on an answer: the Spec is reviewed before it is approved. Done when the list is made, and shown if the person wanted to see it.

### 5. Raise the Questions

Raise one **Question** for each finding, on the Feature in the Tracker, before the Spec is written, so that the User story can name it. The Question ID is `<short name>.Q<n>`, with the number the conventions define: the highest number ever used in the Feature, plus one, starting from 1. Use the form that `docs/agents/agent-factory.md` gives for a Question in the Tracker, and create it in the way `docs/agents/issue-tracker.md` describes. After the first line, the Question holds:

- **What was found**: the case, in one or two sentences.
- **The evidence for each version**: the exact words, the file or the section, for the code and for the document. Quote the other version when only one of them goes into the User story.
- **The possible answers**: each one a sentence the person can pick, with the last one open for another answer.

```question
payments.Q3

The document says a reminder goes out when an invoice is 30 days overdue (Operations manual v3, chapter 4). The code sends it at 14 days (src/Jobs/NightlyBilling.cs, "DaysOverdue >= 14").

Which is right for the new system?

1. 14 days, as the code does.
2. 30 days, as the document says.
3. Another number.
```

Then add `Open: <Question ID>` under the User story concerned (step 6). Until the answer, the open User story says what the code does today, and what the document says when there is no code. The Question holds the other version.

Done when each finding has a Question that exists in the Tracker, and you know the ID of each.

### 6. Write the Spec

Write it in the template of the Spec, with the `Feature:` line and the `Source:` line at the top. What goes into each section:

| Section | In an extracted Spec |
| --- | --- |
| Problem statement | What this part of the legacy system is for, and for whom |
| Solution | What it does today, in a few sentences |
| User stories | The behaviour as its users experience it, with the roles of the old system as actors. Business rules with their exact values. Behaviour that no screen shows. Each with its `Evidence:` line |
| Diagrams | The main flow, and the states of the main object where it has states, in Mermaid |
| Implementation decisions | The constraints the new system has to keep: the data it reads and writes, formats, connections to other systems. Not the structure of the old code |
| Testing decisions | Examples with real values taken from the code and the documents |
| Out of scope | The code in the given paths that was left out on purpose, such as dead code and technical leftovers, each with its place |
| Further notes | The inputs that could not be read, the Questions raised, and anything the reviewer should look at first |

The lines:

- **`Source:`**: starts with `Extracted from`, then each repository as `<repository>@<commit> (<path>, <path>)` with the commit you read and the paths you read, and each document by its name and version, all separated by semicolons.
- **`Evidence:`**: directly under every User story, indented as in the example: the files or the sections of documents it came from, separated by semicolons.
- **`Open: <Question ID>`**: under each open User story, after its `Evidence:` line.
- **`Traces to: legacy:`**: under the User story, as in step 4, when the project has an inventory.
- **`Area:`**: names the part of the new code, a folder or a module, that belongs to the Feature, as path patterns relative to the root of the repository, such as `src/payments/**`. The layout is clear when the project has a folder or a module of the new code that is named for the Feature. Then add the line, and never invent a path that is not in the project. Otherwise leave the line out and say so in the report.

```spec
Feature: payments
Source: Extracted from legacy-billing@4f2a9c1 (src/Invoices, src/Jobs/NightlyBilling.cs); Operations manual v3
Area: src/payments/**

## Problem statement

Clerks need to see which invoices are open and to get them paid.

## User stories

1. S1: As a clerk, I want to see the open invoices, so that I know what to chase.
   Evidence: src/Invoices/InvoiceList.cs; Operations manual v3, chapter 4
   Traces to: legacy:GET /invoices
2. S2: As a customer, I want a reminder when an invoice is 14 days overdue, so that I do not forget to pay.
   Evidence: src/Jobs/NightlyBilling.cs; Operations manual v3, chapter 4
   Open: payments.Q3
```

Write the Spec to the place of the Spec store: for Confluence a page for the Feature under the page that `spec-store.parent-page` names, for repository files the file in the folder that `spec-store.folder` names. Done when the Spec is in its place, and it holds a `Source:` line that names each repository with its commit and each document, and an `Evidence:` line under every User story.

### 7. Submit for approval

Submit the Spec in the way the project's stores define: the `epic-statuses` keys in `docs/agents/issue-tracker.md` name the status that means Spec awaiting approval, and the Feature record is moved to it. A person approves, through the normal approval, and this skill never does. The product owner or SME may change and add User stories before approving; the new system does what they want now, not only what the old one did.

The Feature status Needs info is worked out by `agent-factory` from the open Questions of the Feature. You never set it, and you never move the Feature out of it by hand.

Done when the Feature record shows the Spec as awaiting approval, or you have named in the report what stopped you.

### 8. Report

End with a short report:

- **Read**: each repository with its commit and paths, and each document.
- **Could not be read**: each input with the reason, and so what the Spec is not based on.
- **User stories**: the number written, and how many are open.
- **Questions**: each Question raised, with its ID and the User story that waits for it.
- **Left out**: the code left out, with its place.
- **Not covered**: when the project has an inventory, the entry points assigned to the Feature that no User story covers. Without an inventory, leave out Not covered and say nothing about coverage.
- **Area**: the Area you added, or that you left it out and why.
- **Where**: the place of the Spec, and that it waits for a person to approve it.

Done when the report holds each of these.

## Second run

The second run brings a Spec up to date after the Questions on its Feature are answered, and keeps everything that points to the User stories valid: Tickets, traces and the answers themselves name User stories by number. A person starts it; it needs the short name of step 1 and nothing from step 2.

### A. Read

Read the Spec in its place, and every Question of the Feature in the Tracker with its status and its answer. List each User story that has an `Open:` line, and sort them: the **answered** ones, whose Question has an answer, and the **waiting** ones, whose Question has none. Done when every `Open:` line of the Spec is in one of the two lists.

### B. Rewrite the answered User stories

Change each answered User story and nothing else: a waiting User story, a User story without `Open:` and every other section stay as they are, also where you see something to improve.

For an answered User story:

- Rewrite it to the answer: the text of the User story says what the answer decided, with the exact values of the answer. An answer of another number or another rule is written as the person gave it.
- Keep its number, its `Evidence:` line and its `Traces to:` lines.
- Replace the `Open: <Question ID>` line, in the same place, with `Decided by: <Question ID>`.
- When the answer chooses the version the User story already says, the text stays, and only the line changes.
- When the answer is unclear, or decides more than the one User story, leave the User story open and name it in the report.

Numbers are kept, and a number that was used is never used again: each User story keeps its number, a new User story takes the highest number ever used in the Spec plus one, and a User story that an answer removes keeps its line as `S<n>: (removed)`, as the conventions say.

Done when each answered User story has the answer in its text and a `Decided by:` line, and a comparison of the new Spec with the old one shows no other change than these. Places that still quote the old text, such as an example under Testing decisions or the list of Questions in Further notes, are not edited; they go into the report.

### C. Write, submit and check

Write the Spec back to its place. An edit to an approved Spec sends the Feature back to Spec awaiting approval, as for any Spec: submit it as in step 7, with the same status move, and never approve it. Then run the check command of the project, `agent-factory check`, and read its problems for this Feature. Done when the Spec is in its place, the Feature record shows it as awaiting approval, and the check command reports no problem for the Feature, or you have named each problem in the report.

### D. Report

- **Changed**: each User story rewritten, by number, with the Question that decided it.
- **Unchanged**: the number of User stories left as they were.
- **Quoting the old text**: each place of the Spec outside the User stories that still quotes the old text, for the reviewer.
- **Still open**: each waiting User story with its Question, and each answered one that you left open with the reason.
- **Where**: the place of the Spec, and that it waits for a person to approve it.

## Stop for size

A half-read Feature gives a half Spec that looks complete, and a mixed Feature gives a Spec nobody can approve as one. So a Feature that is too big for one run is split by the people who decide the Features, on the map, and you write nothing until they have. Stop for size is decided in steps 3 and 4, before the first Question is raised. If you notice either case later, discard the Spec text and the notes you have, write no Spec, change no status, and report it, naming the Questions already raised so that the person can keep or close them.

1. **Write nothing.** No Spec, no Question of step 5, no change of any status, no Feature record for a part of the split.
2. **Work out a proposed split.** For each part: a proposed short name that no Feature uses yet, one line of what it does, and the inputs that belong to it (paths, entry points, documents). Every input you were given is in exactly one part, and a part fits one session.
3. **Raise one Question on the map.** The map is the Epic labelled `wayfinder:map` that `docs/agents/issue-tracker.md` names. Use the ID `<short name>.Q<n>` with the short name the person gave and the number the conventions define, and create it under the map in the way `docs/agents/issue-tracker.md` describes. After the first line it holds what was found (which of the two cases, with the counts that show it), the proposed split, and the possible answers, the last one open. When the project has no map, put the same Question in the report and say that no map was found.
4. **Report.** Say that no Spec was written and why, give the Question ID and where it lives, and list the proposed split. The person decides the Features on the map and runs the skill again for each one.

```question
billing.Q1

The inputs given for billing cover two separate functions: invoices (GET /invoices, POST /invoices/{id}/pay, InvoiceListScreen, NightlyBilling job, ArchiveInvoicesCommand) and customers (GET /customers/{id}/balance, CustomerEditScreen, AgedDebtorsReport). No Spec was written.

Proposed split:

- billing: the invoice routes, the invoice list screen, the nightly job and the archive command (src/Web/InvoicesController.cs, src/Web/InvoiceListScreen.cs, src/Jobs/NightlyBilling.cs, src/Cli/ArchiveInvoicesCommand.cs).
- customers: the balance route, the edit screen and the aged debtors report (src/Web/CustomersController.cs, src/Web/CustomerEditScreen.cs, src/Reports/AgedDebtorsReport.cs).

How should the legacy system be split?

1. As proposed.
2. Into other Features.
3. Keep one Feature, with fewer inputs.
```

Done when nothing is written, the Question exists on the map or stands in the report, and the report says that no Spec was written.
