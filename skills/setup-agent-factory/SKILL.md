---
name: setup-agent-factory
description: "Add the agent factory conventions and the Project configuration to this repo's docs/agents/ files. Run once per repo after /setup-matt-pocock-skills, and again to change a store."
disable-model-invocation: true
---

# Setup Agent Factory

Give this repository what the agent factory tools and agents read, on top of what `/setup-matt-pocock-skills` wrote:

- **Project configuration**: a **block** of YAML between two `---` lines at the very top of three files in `docs/agents/`. Programs read the block and nothing else.
- **Conventions document**: the prose of `docs/agents/agent-factory.md`. It tells people and agents how this project writes IDs and the lines that link artifacts.

This is a prompt-driven skill. Explore, ask, show the difference, then write. Two rules hold in every step:

- **Add only.** The prose the framework wrote in its files stays as it is, byte for byte, and so does every skill of the framework.
- **Addresses and account names only.** Credentials stay on each person's own machine. When the developer offers a password, a token or a key, leave it out of every file and tell them it was left out.

## Process

### 1. Explore

Read what the repository holds now:

- **The framework's setup**: `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, and the `## Agent skills` section in `CLAUDE.md` or `AGENTS.md`. When one of the three is missing, stop. Name what is missing and ask the developer to run `/setup-matt-pocock-skills` first. That skill writes `triage-labels.md` only when the framework's `triage` skill is installed.
- **An earlier run of this skill**: a block at the top of either framework file, or `docs/agents/agent-factory.md`. The values found there are this run's proposals.
- **The Tracker in use**: the prose of `issue-tracker.md` says where the framework's skills record issues.
- **The names in use**: the "Label in our tracker" column of the table in `triage-labels.md`.
- **The code**: `git remote -v` for the git host and the repository, `git symbolic-ref --short refs/remotes/origin/HEAD` for the default branch.
- **The ignored files**: `.gitignore`.

Done when the framework's setup is found complete, or you have stopped and said what is missing.

### 2. Ask

Summarise what you found. Then take the sections in order: one section, one answer, then the next.

Lead each section with a **proposal** so the developer can accept it in a word. The proposal is the value of an earlier run, else what exploration found, else the default named in the section.

**Section A: Tracker.** Where Features, Tickets and Questions are recorded. Propose the kind that the prose of `issue-tracker.md` describes.

| Kind | Ask for |
| --- | --- |
| `jira` | The site as a host name, such as `example.atlassian.net`, and the project key |
| `github-issues` | The repository as owner and name. Propose the one of the git remote |
| `local-markdown` | The folder that holds one folder per Feature. Propose `.scratch` |

For any other Tracker, stop and say that this version reads these three kinds.

**Section B: Spec store.** Where Specs and the list of Requirements are kept. It is chosen independently of the Tracker. Propose `confluence` on the same site when the Tracker is `jira`, else `repository-files`.

| Kind | Ask for |
| --- | --- |
| `confluence` | The site, the space key, the ID of the page that the Specs sit under, and the ID of the Requirements page |
| `repository-files` | The folder of the Specs (propose `docs/specs`) and the file of the Requirements (propose `docs/requirements.md`) |

The place of the Requirements is optional: a project without such a list leaves it out.

**Section C: Code.** The git host, the repository as owner and name, and the default branch. Propose all three from the git remote in one line. `github` is the git host this version reads; for any other host, stop and say so.

**Section D: Ticket status names.** The name the Tracker uses for each of the eight Ticket statuses: a status in Jira, a label in GitHub Issues, the value of the `Status:` line in local markdown. Ask one question:

> Do you want to keep these names? (recommended: **yes**)

Show all eight with the question. For `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` and `wontfix`, propose the name the table in `triage-labels.md` gives, which by the framework's default equals the role. For `in-build`, `in-review` and `done`, propose the status itself. Collect only the names that differ. When the developer gives one of the five another name than the table holds, tell them that the framework's skills read the table, and that the table is theirs to change.

**Section E: People.** Three lists, each with at least one person:

- who may approve Specs,
- who may approve Ticket breakdowns,
- who may move a Ticket from one Ticket status to another.

A person has a name and at least one account: the account in the Tracker, the account on the git host, or both. In Jira the account is the account ID, which stands in the address of the person's profile page. On GitHub it is the user name. A `local-markdown` Tracker has no accounts, so there a person has a git host account. Propose the Spec approvers for the other two lists.

Done when every key of the [templates](./templates/) for the chosen kinds has an answer, and the place of the Requirements is either answered or left out.

### 3. Draft and show the difference

Draft the three files from the [templates](./templates/), which hold one folder per file. `<kind>` is the kind chosen in section A or B.

| File | Block, from these YAML parts in this order | Prose below the block |
| --- | --- | --- |
| `docs/agents/issue-tracker.md` | `issue-tracker/tracker-<kind>.yaml`, `issue-tracker/spec-store-<kind>.yaml`, `issue-tracker/code-github.yaml` | What the file holds now |
| `docs/agents/triage-labels.md` | `triage-labels/ticket-statuses.yaml` | What the file holds now |
| `docs/agents/agent-factory.md` | `agent-factory/people.yaml` | `agent-factory/conventions.md`, `agent-factory/tracker-<kind>.md`, `agent-factory/spec-store-<kind>.md`, in this order |

- **A file** is a line `---`, the YAML parts, a line `---`, then each prose part after an empty line.
- **In a YAML part**, put the developer's answer in place of every example value and keep the keys and the comments. Leave out the key of the Requirements place when the developer left it out.
- **A prose part** is copied as it is. Its examples, such as `payments`, serve every project.
- **A file that already has a block** keeps every key and comment this skill does not write, because other tools add their own keys to the same block. Replace only the keys of the YAML parts above.

Draft the two other additions:

- In the `## Agent skills` section of the project's agent instructions, after its last sub-block, the pointer to the conventions document:

  ```markdown
  ### Agent factory

  IDs and linking lines: read before writing or citing a Spec, a Ticket, a Question, a commit, a branch or a pull request. See `docs/agents/agent-factory.md`.
  ```

- In `.gitignore`, the line `.agent-factory/`, the local cache of the agent factory tools.

Show the developer the **difference** between every file as it is now and its draft, and name each file that stays the same. Take their corrections, redraft, and show the difference again.

Done when the developer has agreed to the difference you showed last. Until then nothing is written.

### 4. Write

Write the drafts exactly as agreed. Done when all of these hold:

- Each of the three `docs/agents/` files has `---` as its first line.
- `git diff` of the two framework files shows changed lines inside the block only.
- The `## Agent skills` section holds one `### Agent factory` sub-block, and the rest of that file is unchanged.
- `.gitignore` holds the line `.agent-factory/` once.
- This run changed five files at most: the three `docs/agents/` files, the agent instructions file and `.gitignore`.

### 5. Done

Tell the developer which files changed. Name the command that checks the result: `agent-factory check`, the check command of the agent factory command-line tool, reports every missing or wrong value of the Project configuration with its file and its key. To change a store or a person later, they run this skill again.
