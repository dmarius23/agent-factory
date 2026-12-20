---
name: setup-agent-factory
description: "Set up this repo for the agent factory: runs the framework's setup first when it was not run, then adds the conventions and the Project configuration to docs/agents/. Run once per repo, and again to change a store."
disable-model-invocation: true
---

# Setup Agent Factory

Give this repository what the agent factory tools and agents read, on top of what `/setup-matt-pocock-skills` writes. This skill is the one command to run: when the framework's setup was not run, step 1 runs it first.

What this skill writes:

- **Project configuration**: a **block** of YAML between two `---` lines at the very top of three files in `docs/agents/`, and of a fourth for drift. Programs read the block and nothing else.
- **Drift file**: `docs/agents/drift.md`, optional, with a block of its own for the drift checks: the baseline, the exempt commit types, the ignored paths and the accepted-commits file. Its prose explains the rules.
- **Conventions document**: the prose of `docs/agents/agent-factory.md`. It tells people and agents how this project writes IDs and the lines that link artifacts.

This is a prompt-driven skill. Explore, ask, show the difference, then write. Two rules hold in every step:

- **Add only.** The prose the framework wrote in its files stays as it is, byte for byte, and so does every skill of the framework. That prose is the developer's to change: when an answer differs from what it says, tell them that the framework's skills follow the prose. A changed name they edit in its table. A changed Tracker they switch with `/setup-matt-pocock-skills`, and then run this skill again, which restores the block.
- **Addresses and account names only.** That is all this skill asks for and all it writes. Credentials stay on each person's own machine. When the developer offers a password, a token or a key, or an earlier block holds one, leave it out of every file and tell them it was left out.

## Process

### 1. Explore

Read what the repository holds now:

- **The framework's setup**: `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, and the `## Agent skills` section in `CLAUDE.md` or `AGENTS.md`. When all three are there, go on. When one is missing, run the framework's setup now, as "Running the framework's setup" below says, and read the three again afterwards. A framework setup that was run before is not repeated: what is there stays, and the developer is asked nothing twice.
- **An earlier run of this skill**: a block at the top of either framework file, or `docs/agents/agent-factory.md`.
- **The Tracker in use**: the prose of `issue-tracker.md` says where the framework's skills record issues.
- **The names in use**: the "Label in our tracker" column of the table in `triage-labels.md`.
- **The code**: `git remote -v` for the git host and the repository, `git symbolic-ref --short refs/remotes/origin/HEAD` for the default branch, which is the name after `origin/`.
- **The ignored files**: `.gitignore`.
- **The head of the default branch**: `git rev-parse origin/<default branch>`, the full commit ID, which becomes the baseline of the drift checks.

**Running the framework's setup.** `/setup-matt-pocock-skills` is a skill that only the developer starts, so you do not call it. Read its `SKILL.md`, where the framework's skills are installed (`.agents/skills/setup-matt-pocock-skills/` or `.claude/skills/setup-matt-pocock-skills/`), and follow it in this conversation as if the developer had run it. Tell the developer that this is what you are doing. Its questions are the developer's to answer, and its files are written the way it says. Do not copy its steps into this skill, and change nothing in it. That skill writes `triage-labels.md` only when the framework's `triage` skill is installed, so when `triage` is missing after the setup, stop and say: install `triage`, then run this skill again.

When the framework's skills are not installed at all, stop. Say that this repository has none of them yet and name the one command that installs both sets: `npx skills@latest add mattpocock/skills dmarius23/agent-factory`. Then ask the developer to run `/setup-agent-factory` again.

Done when you have read all seven and the framework's setup is complete, either because it was or because you ran it, or you have stopped and said what is missing.

### 2. Ask

Summarise what you found. Then take the sections in order: one section, one answer, then the next.

Lead each section with a **proposal** so the developer can accept it in a word. The proposal is the value of an earlier run, else what exploration found, else the default named in the section.

**Section A: Tracker.** Where Features, Tickets and Questions are recorded. Propose the kind that the prose of `issue-tracker.md` describes.

| Kind | Ask for |
| --- | --- |
| `jira` | The site as a host name, such as `example.atlassian.net`, the project key, and the names of the four Epic statuses that carry the approvals: the Spec awaits approval, the Spec was approved, the breakdown was approved, and the Feature was dropped (ask for them in section D) |
| `github-issues` | The repository as owner and name. Propose the one of the git remote |
| `local-markdown` | The folder that holds one folder per Feature. Propose the one the prose names |

For any other Tracker, stop and say that this version reads these three kinds.

**Section B: Spec store.** Where Specs and the list of Requirements are kept. It is chosen independently of the Tracker. Propose `confluence` on the same site when the Tracker is `jira`, else `repository-files`.

| Kind | Ask for |
| --- | --- |
| `confluence` | The site, the space key, the ID of the page that the Specs sit under, and the ID of the Requirements page |
| `repository-files` | The folder of the Specs (propose `docs/specs`) and the file of the Requirements (propose `docs/requirements.md`) |

The place of the Requirements is optional: a project without such a list leaves it out.

Then ask one more question, which decides whether coverage of a legacy system is on:

> Does this project replace a legacy system? (recommended: **no**, unless the Specs are extracted from an existing system)

- **No**: write no key for the inventory. Coverage stays off, and no result mentions it.
- **Yes**: ask where the inventory of the legacy entry points is kept, with the default of the Spec store: for `confluence` the title of a page of the space (propose `Legacy system`), for `repository-files` a file of the repository (propose `legacy/entry-points.md`). They are the `spec-store.inventory-page` and `spec-store.inventory-file` keys. The page or the file need not exist yet: `/coverage-check` writes it on its first run.

**Section C: Code.** The git host, the repository as owner and name, and the default branch. Propose all three from the git remote in one line. `github` is the git host this version reads; for any other host, stop and say so.

**Section D: Ticket status names.** The name the Tracker uses for each of the eight Ticket statuses: a status in Jira, a label in GitHub Issues, the value of the `Status:` line in local markdown. Ask one question:

> Do you want to keep these names? (recommended: **yes**)

Show all eight with the question. For `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix`, propose the name the table in `triage-labels.md` gives, which by the framework's default equals the role. For `in-build`, `in-review` and `done`, propose the status itself. Collect only the names that differ.

For a `jira` Tracker, ask in the same question for the four Epic statuses. Propose `Spec awaiting approval` for the Spec awaiting approval, and for the others the Jira statuses of the workflow of the Epic that follow it: the status an Epic is in once the Spec is approved, the status once the breakdown is approved, and the status of a dropped Feature. They are the `tracker.epic-statuses` keys of the template. Also ask the name of each Question status: open, answered and closed (propose `Open`, `Answered` and `Closed`).

**Section E: People.** Three lists, each with at least one person:

- who may approve Specs,
- who may approve Ticket breakdowns,
- who may move a Ticket from one Ticket status to another.

A person has a name and at least one account: the account in the Tracker, the account on the git host, or both. In Jira the account is the account ID, which stands in the address of the person's profile page. On GitHub it is the user name. A `local-markdown` Tracker has no accounts, so there a person has a git host account. Propose the Spec approvers for the other two lists.

Done when every key of the [templates](./templates/) for the chosen kinds has an answer, and the place of the Requirements and the answer about a legacy system are either answered or left out.

**Section F: Drift checks.** Propose to write `docs/agents/drift.md`, so that the drift checks run from the first day. Ask one question:

> Do you want the drift checks? (recommended: **yes**)

- **Yes**: the baseline (`drift-since`) is the head of the default branch that you read, so that only later commits are judged. Propose the starting list of ignored paths, which the developer edits: documentation (`docs/**`), the framework's own folders (`docs/agents/**`, `.agents/**`, `.claude/**`), and build and CI files (`.github/**`, the package files, the build configuration the project has). Keep the exempt commit types and the path of the accepted-commits file at their defaults, so write neither key unless the developer names others. Offer the CI step too, with its own question:

  > Do you want the drift check on each pull request? (recommended: **yes**)

  The CI step is the GitHub Actions workflow `ci/agent-factory-drift.yml`, which runs the drift check on each pull request, warns, and never fails the build. When the developer accepts it, name the CI secrets it needs, which the developer adds in the repository settings and never in a file: `ATLASSIAN_EMAIL` and `ATLASSIAN_API_TOKEN`, a service account with read access to Jira and Confluence. Say that GitHub needs none, and that without them the step reports that it could not check and passes. Skip the secrets when the Tracker is not Jira and the Specs are not in Confluence.
- **No**: write no drift file. Drift then shows as not set up, no rule runs and nothing is reported as an error. Running this skill again offers it again.

On a later run, an existing baseline stays as it is unless the developer asks to move it.

### 3. Draft and show the difference

Draft the files from the [templates](./templates/), which hold one folder per file. `<tracker>` is the kind chosen in section A and `<spec-store>` the kind chosen in section B.

| File | Block, from these YAML parts in this order | Prose below the block |
| --- | --- | --- |
| `docs/agents/issue-tracker.md` | `issue-tracker/tracker-<tracker>.yaml`, `issue-tracker/spec-store-<spec-store>.yaml`, `issue-tracker/legacy-inventory-<spec-store>.yaml` (only when the project replaces a legacy system), `issue-tracker/code-github.yaml` | What the file holds now |
| `docs/agents/triage-labels.md` | `triage-labels/ticket-statuses.yaml`, `triage-labels/question-statuses.yaml` | What the file holds now |
| `docs/agents/agent-factory.md` | `agent-factory/people.yaml`, `agent-factory/refresh.yaml` (only when the developer wants another refresh interval of the dashboard than 20 seconds), `agent-factory/version.yaml` (only for a project without a Node.js package file) | `agent-factory/conventions.md`, `agent-factory/tracker-<tracker>.md`, `agent-factory/spec-store-<spec-store>.md`, in this order |
| `docs/agents/drift.md` (only when the developer wants the drift checks) | `drift/drift.yaml`, with the baseline and the ignored paths the developer agreed | `drift/drift.md` |
| `.github/workflows/agent-factory-drift.yml` (only when the developer wants the CI step) | None: a workflow, copied as it is from `ci/agent-factory-drift.yml` | None |

- **A file** is a line `---`, the YAML parts, a line `---`, then each prose part after an empty line.
- **In a YAML part**, put the developer's answer in place of every example value and keep the keys and the comments. Write a key only when it has an answer: leave out the key of the Requirements place when the developer left it out, and the key of the inventory when the project replaces no legacy system, and the account key a person has no account for.
- **A prose part** is copied as it is. Its examples, such as `payments`, serve every project.
- **A file that already has a block** gets each top-level key of its YAML parts replaced whole, with everything under it, so a changed kind leaves no key of the old kind behind. Every other top-level key stays as it is, with its comments: it belongs to another agent factory tool.

Draft the two other additions:

- In the `## Agent skills` section of the project's agent instructions, after its last sub-section, the pointer to the conventions document:

  ```markdown
  ### Agent factory

  IDs and linking lines: read before writing or citing a Spec, a Ticket, a Question, a commit, a branch or a pull request. See `docs/agents/agent-factory.md`.
  ```

- In `.gitignore`, the line `.agent-factory/`, the local cache of the agent factory tools.

Show the developer the **difference** between every file as it is now and its draft, and name each file that stays the same. Take their corrections, redraft, and show the difference again.

Done when the developer has agreed to the difference you showed last. Until then nothing is written.

### 4. Write

Write the drafts exactly as agreed. Done when all of these hold:

- Each of the `docs/agents/` files has `---` as its first line.
- The drift file, when written, has the full ID of a commit as its `drift-since`.
- In the two framework files, `git diff` shows no changed line below the empty line that follows the block.
- The `## Agent skills` section holds one `### Agent factory` sub-section, and the rest of that file is unchanged.
- `.gitignore` holds the line `.agent-factory/` once.
- The workflow, when written, is a byte for byte copy of the template.
- This run changed seven files at most: the four `docs/agents/` files, the workflow, the agent instructions file and `.gitignore`.

### 5. Done

Tell the developer which files changed. Name the command that checks the result: `agent-factory check`, the check command of the agent factory command-line tool, reports every missing or wrong value of the Project configuration with its file and its key. Say what its exit code means: 1 means the Project configuration has an error, so run this skill again; 2 after the line "The Project configuration is valid." means the setup is right and this version of agent-factory has no source yet for the stores it lists, which is not a fault of the setup. To change a store or a person later, they run this skill again.

Done when your message names the changed files and the command.
