---
name: coverage-check
description: "Use in a project that replaces a legacy system, to list the entry points of the old system into an inventory for an SME to confirm, or to report the entry points no approved User story covers. A later run proposes the new entry points and reports the vanished ones; the report raises a Question for each gap the person agrees to."
disable-model-invocation: true
---

# Coverage Check

Build the **inventory**: one table of the **legacy entry points**, every route, screen, batch job, report and command through which the old system is used. Each row names one entry point and the one Feature that owns it. Later, plain code compares the inventory with the Specs, and an entry point that no approved User story traces to is a **gap**. The inventory is only as good as this run and the SME's check, so the run ends with a person confirming it.

This is a prompt-driven skill. Explore, ask, show the proposal, then write. Reporting is the second job of the skill: it shows the gaps and raises **Questions** for them (step 8). Two rules hold in every step:

- **Rows belong to people.** People edit the inventory directly, like a Spec: they add an entry point the agent missed and remove one that is wrong. This skill adds rows the person agreed to, and never removes or changes a row that is already there. Confirmed rows stay exactly as the SME left them.
- **The SME confirms.** The `Confirmed by:` line carries a person's name and a date, so only that person writes it. This skill never writes it and never edits it.

A run is a **first run** when the place of the inventory holds no rows, and a **later run** when it holds rows. A run covers all the legacy code it was given, or one **part** of it at a time when the code is too large for one session. A partial list is always labelled partial.

## Process

### 1. Explore

Read what the project holds now:

- **The place of the inventory**: the `spec-store.inventory-page` key (Confluence) or the `spec-store.inventory-file` key (repository files) in the block at the top of `docs/agents/issue-tracker.md`. When neither key is there, stop. Say that coverage is off for this project and that `/setup-agent-factory` turns it on after asking whether the project replaces a legacy system.
- **What the place holds**: no rows means a first run. A table with rows means a later run: read every row, the `Scanned:` line (the parts already listed) and the `Confirmed by:` line (present or absent, with its date).
- **The conventions**: `docs/agents/agent-factory.md` for the short name of a Feature and the form of a legacy entry point, and `docs/agents/issue-tracker.md` for how to read the Features of the Tracker.
- **The Features in the Tracker**: the short name and title of each Feature. Skip Features that were dropped.

Done when you have the place of the inventory, can say whether this is a first or a later run, and have the list of Features.

### 2. Ask

Ask for these, in one message:

- **Where the legacy code is**: a folder of this repository, or another repository by its path or address. The code is read where it is and is never copied into this project.
- **An existing feature list**, optional: a document, spreadsheet or page that already splits the old system into parts. Read it in full.
- **The part of the code to work on**, optional: the folders to list, when the person wants only a part. Default on a first run: all of it. Default on a later run: the parts the `Scanned:` line names, so that new and vanished entry points are found there.

On a later run the legacy code is the one the `Scanned:` line names, unless the person says it moved. Done when you can name the code and the part you will read, and you have named each of the three the person left unanswered.

### 3. Size the work, then list the entry points

Count the files of the part you were given before reading any of them. When you can read every one of them in this session, the part is one **part**. When you cannot, cut it into parts along its folders, such as one top-level folder or one module each, and say how many parts there are and in which order you will take them.

Work through the parts one at a time and finish each before the next: go through its code and list every entry point of each kind.

| Kind | Examples of what to look for |
| --- | --- |
| `route` | HTTP routes, controller actions, API endpoints |
| `screen` | Windows, pages, forms, and the menu items that open them |
| `batch job` | Scheduled and nightly jobs, queue consumers, services that run on a timer |
| `report` | Printed and exported reports, scheduled extracts |
| `command` | Command-line programs, console commands, scripts that people run |
| `other` | A way of using the system that fits none of the above |

For each entry point record three things:

- **Entry point**: the name as the code has it, such as `GET /invoices`, `InvoiceListScreen`, `NightlyBilling job`. Copy the spelling of the code. Names are unique in the inventory: when two entry points share a name, add what tells them apart, such as the HTTP method or the class.
- **Kind**: one of the six in the table.
- **Where in the code**: the file or class that defines it, relative to the root of the legacy code.

Search by what runs: read the registration of routes, the scheduler and its job list, the menu definitions, the report catalogue and the command table, then open each file they point to. A part is finished when every file under it is either behind an entry point you listed or has been read and has none. A part you did not finish is not finished: it stays out of the `Scanned:` line.

Stop taking parts when the next one no longer fits in this session. Done when every part you took is finished, and you can name the parts that are left, if any.

### 4. Compare with the inventory (later run)

Skip this step on a first run. Compare your list of this run with the rows of the inventory, by entry point name, exactly as spelled:

- **New**: an entry point in your list with no row. Propose a row for it in step 5.
- **Vanished**: a row whose `Where in the code` lies in a part you finished in this run, and whose entry point you did not find. Report it, with the file where it used to be. Look for it once more, by name, in the whole part, before you call it vanished: a renamed or moved entry point is a new row and a vanished row at once, so say that they may be the same.
- **Unchanged**: every other row. A row outside the parts you finished is not judged: say that you did not look at it.

The SME decides about each new and vanished entry point: whether to add the row, remove it or retire it. You change no row of the inventory, a confirmed one least of all, and you never fill the `Retired` column. Done when every row of the inventory is in one of the three groups, or marked as not looked at.

### 5. Propose a Feature for each new entry point

On a first run every entry point of your list is new. Give each new entry point the short name of exactly one Feature, taken from the Features in the Tracker and from the feature list. Match by what the entry point does, and by where it sits in the code when the code is grouped by part.

- **An entry point that fits no Feature** keeps an empty Feature cell. Never invent a Feature to hold it.
- **Retired stays empty.** Only the SME retires an entry point, and gives the reason.

Show the person the proposal as a table with the columns Entry point, Kind, Feature, Retired and Where in the code, holding only the new rows. On a later run show beside it the vanished entry points, each with its row as it stands. Take their corrections, redraft, and show it again. Done when the person has agreed to the table you showed last.

### 6. Write the inventory

Write the agreed rows to the place of step 1: for `spec-store.inventory-page` a page of the Spec store's space with that title, for `spec-store.inventory-file` that file, with its folder made when it is missing. On a later run, append the agreed new rows below the existing ones and update the `Scanned:` line; leave every other line and row as it is. Write it in this form, because the parser of the agent factory reads it:

```markdown
# Legacy system

Scanned: legacy-billing@4f2a9c1 (src/Invoices)

| Entry point | Kind | Feature | Retired | Where in the code |
| --- | --- | --- | --- | --- |
| `GET /invoices` | route | billing | | src/Web/InvoicesController.cs |
```

- **The `Scanned:` line** stands on a line of its own above the table and names the finished parts of the legacy code: the repository with the commit you read and the folders, or the folder of this repository. It tells the reader what the list does not cover. Write it after each finished part, never for a part you did not finish. On a later run, keep the parts already there and add or re-date those you read now.
- **No `Confirmed by:` line on a first run.** Until a person adds it, every result that comes from the inventory is marked as provisional. On a later run leave the line as the SME wrote it.
- **A new row is unseen** until the SME has looked at it: it is provisional by itself, and the confirmed rows stay as confirmed as before. The table has no column for this, so say which rows are new in your closing message; the history of the page or file shows when each was added.
- **One row per entry point**, with an empty cell where a column has nothing.

Done when the place holds the table and the `Scanned:` line, every agreed row is in it, and no row that was there before has changed.

### 7. Ask the SME to confirm, or hand over what is left

Tell the person what you wrote and where. Ask the SME to:

1. Check each row against what they know of the old system: add the entry points that are missing, remove those that are wrong, correct a Feature. On a later run, this includes the new rows, which are unseen, and the vanished entry points you reported.
2. Confirm the inventory by writing the line `Confirmed by: <name>, <date>` below the `Scanned:` line, for example `Confirmed by: Ion Radu, 2026-12-02`. After a later run the SME renews the date once they have seen the new rows.

Say that the inventory stays provisional until that line is there, and that the line is theirs to write.

When parts are left, the finished parts are already written (step 6). Begin your message with this sentence: "This inventory is partial: it covers only <the parts of the Scanned: line>." Then name each part that is left, and either take the next part from step 3 with the same person or say that running the skill again on it continues the work. A partial list is never described as complete, in the message or in the page.

Done when your message names the place of the inventory, the number of entry points by kind, the entry points with no Feature, the new rows and the vanished entry points of this run, the parts that are left, and the two things the SME does.

### 8. Report the coverage, and raise Questions for the gaps

Run this step when the person asks for the coverage report, or after step 7. It reads the inventory and never changes it. Work through the sub-steps in order.

1. **Read the result.** Run `agent-factory check --json` and read its `coverage` property. It has one of two shapes:
   - `{ "state": "not-applicable" }`: the project has no inventory to read, because none is configured or its page or file is not written yet. Say that coverage is off and, when step 1 found a place, that a first run writes the inventory. Stop.
   - An object with `provisional` (boolean), `project` (the numbers), `features` (one entry per Feature, each with `feature` and `state` of `counted`, `unknown` or `not-applicable`), `gaps` (each with `feature`, `name`, `kind` and `where`) and `unassigned` (each with `name`, `kind` and `where`).

   When `coverage` is absent, the sources could not be read: say so and stop. Run `agent-factory status --json` for the Questions of each Feature. Take every number, state and list from that JSON, and compute nothing: no count, no percentage, no comparison of the inventory with the Specs. When `provisional` is true, say so first.

   Done when you hold the `coverage` object of the second shape, or have said why you stop.

2. **Show it.** Show the gaps of each Feature, each with its kind and its place in the code, then the entry points that no Feature owns. Then offer to raise one Question for each, and wait. Raise none before the person agrees; raise only those they agree to.

   Done when the person has named the entry points they want a Question for.

3. **Point at a User story.** For a gap, name an existing User story of its Feature that seems to cover the entry point, with the reason. The person decides. The line `Traces to: legacy:<entry point>` goes into a Spec only by the person's hand. Never edit a Spec that is approved or awaiting approval.

   Done when each agreed gap has a suggested User story or the note that none fits.

4. **Skip what is raised.** For each agreed entry point, read the open Questions in the Tracker through the `link` of each open Question in the status JSON, and for an unassigned entry point also the open Questions on the map. When an open Question names the entry point, raise none and say which Question it is.

   Done when every agreed entry point has been checked against the open Questions, and the ones that already have a Question are marked as skipped.

5. **Raise one Question per entry point.** Follow `docs/agents/agent-factory.md` for the Question ID and for where the Tracker holds it.
   - **A gap**: on the Feature it is assigned to. The Question names the entry point as the inventory spells it, and offers three answers: add a User story that traces to it, retire it with a reason, or assign it to another Feature.
   - **An unassigned entry point**: on the map. The Question names the entry point and asks which Feature owns it, or whether it is retired.

   Done when every agreed entry point that was not skipped has its Question. Finish with the list of Questions raised, each with its ID and link, and the entry points skipped with the open Question that names them. A second run of the report raises none of them again.
