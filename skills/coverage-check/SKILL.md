---
name: coverage-check
description: "List the entry points of the legacy system from its code, propose a Feature for each, and write the inventory for an SME to confirm. Run in a project that replaces a legacy system."
disable-model-invocation: true
---

# Coverage Check

Build the **inventory**: one table of the **legacy entry points**, every route, screen, batch job, report and command through which the old system is used. Each row names one entry point and the one Feature that owns it. Later, plain code compares the inventory with the Specs, and an entry point that no approved User story traces to is a **gap**. The inventory is only as good as this run and the SME's check, so the run ends with a person confirming it.

This is a prompt-driven skill. Explore, ask, show the proposal, then write. Two rules hold in every step:

- **Rows belong to people.** People edit the inventory directly, like a Spec: they add an entry point the agent missed and remove one that is wrong. This skill writes rows into a place that holds none, and never removes or changes a row that is already there.
- **The SME confirms.** The `Confirmed by:` line carries a person's name and a date, so only that person writes it. This skill leaves it out.

## Process

### 1. Explore

Read what the project holds now:

- **The place of the inventory**: the `spec-store.inventory-page` key (Confluence) or the `spec-store.inventory-file` key (repository files) in the block at the top of `docs/agents/issue-tracker.md`. When neither key is there, stop. Say that coverage is off for this project and that `/setup-agent-factory` turns it on after asking whether the project replaces a legacy system.
- **What the place holds**: a page or file that already has an inventory table is the SME's. Stop, show the person that table, and say that this version of the skill writes a first inventory only; they edit the rows by hand.
- **The conventions**: `docs/agents/agent-factory.md` for the short name of a Feature and the form of a legacy entry point, and `docs/agents/issue-tracker.md` for how to read the Features of the Tracker.
- **The Features in the Tracker**: the short name and title of each Feature. Skip Features that were dropped.

Done when you have the place of the inventory, found it free of rows, and have the list of Features.

### 2. Ask

Ask for these, in one message:

- **Where the legacy code is**: a folder of this repository, or another repository by its path or address. The code is read where it is and is never copied into this project.
- **An existing feature list**, optional: a document, spreadsheet or page that already splits the old system into parts. Read it in full.
- **The part of the code to work on**, optional: the folders to list, when the person wants only a part. Default: all of it.

Done when you can name the code you will read and have said which of the three the person did not give.

### 3. List the entry points

Go through the legacy code and list every entry point of each kind:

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

Search by what runs: read the registration of routes, the scheduler and its job list, the menu definitions, the report catalogue and the command table, then open each file they point to. Done when every file under the part you were given is either behind an entry point you listed or has been read and has none.

### 4. Propose a Feature for each entry point

Give each entry point the short name of exactly one Feature, taken from the Features in the Tracker and from the feature list. Match by what the entry point does, and by where it sits in the code when the code is grouped by part.

- **An entry point that fits no Feature** keeps an empty Feature cell. Never invent a Feature to hold it.
- **Retired stays empty.** Only the SME retires an entry point, and gives the reason.

Show the person the proposal as a table with the columns Entry point, Kind, Feature, Retired and Where in the code. Take their corrections, redraft, and show it again. Done when the person has agreed to the table you showed last.

### 5. Write the inventory

Write the agreed table to the place of step 1: for `spec-store.inventory-page` a page of the Spec store's space with that title, for `spec-store.inventory-file` that file, with its folder made when it is missing. Write it in this form, because the parser of the agent factory reads it:

```markdown
# Legacy system

Scanned: legacy-billing@4f2a9c1 (src/Invoices)

| Entry point | Kind | Feature | Retired | Where in the code |
| --- | --- | --- | --- | --- |
| `GET /invoices` | route | billing | | src/Web/InvoicesController.cs |
```

- **The `Scanned:` line** stands on a line of its own above the table and names the parts of the legacy code you listed: the repository with the commit you read and the folders, or the folder of this repository. It tells the reader what the list does not cover.
- **No `Confirmed by:` line.** Until a person adds it, every result that comes from the inventory is marked as provisional.
- **One row per entry point**, with an empty cell where a column has nothing.

Done when the place holds the table and the `Scanned:` line, and every row of the agreed table is in it.

### 6. Ask the SME to confirm

Tell the person what you wrote and where. Ask the SME to:

1. Check each row against what they know of the old system: add the entry points that are missing, remove those that are wrong, correct a Feature.
2. Confirm the inventory by writing the line `Confirmed by: <name>, <date>` below the `Scanned:` line, for example `Confirmed by: Ion Radu, 2026-12-02`.

Say that the inventory stays provisional until that line is there, and that the line is theirs to write.

Done when your message names the place of the inventory, the number of entry points by kind, the entry points with no Feature, and the two things the SME does.
