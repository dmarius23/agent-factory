# agent-factory

Traceable delivery on top of [mattpocock/skills](https://github.com/mattpocock/skills): every commit traces to a Ticket, every Ticket to a User story of a Spec, and the status of every Feature is worked out from what the Tracker, the Spec store and the repository hold.

The work is tracked in Jira project AF and Confluence space AgentFacto. See `docs/agents/issue-tracker.md` for the conventions and `GLOSSARY.md` for the vocabulary.

## Setting up a project

One command installs the framework's skills and the setup skill of the extension, and one skill sets up both. In the repository, install, then run `/setup-agent-factory`:

```sh
npx skills@latest add mattpocock/skills dmarius23/agent-factory
```

When the repository has not had the framework's own setup (`/setup-matt-pocock-skills`), `/setup-agent-factory` runs it first and then goes on. A repository that was set up already is asked nothing twice. To add only the setup skill to a repository that uses the framework, `--skill setup-agent-factory` after the repository name does it.

The skill asks where the project keeps its Tickets, its Specs and its code and who approves, then writes the Project configuration and the conventions document into `docs/agents/` and points the project's agent instructions to them.

## Checking coverage of a legacy system

In a project that replaces a legacy system, install `/coverage-check` the same way. On its first run the agent lists the entry points of the legacy code, proposes a Feature for each, writes the inventory in the place that `/setup-agent-factory` configured, and asks an SME to check and confirm it:

```sh
npx skills@latest add dmarius23/agent-factory --skill coverage-check
```

## Extracting a Spec from a legacy system

In the same project, install `/extract-spec`. Give it the short name of one Feature and the legacy code, the old documents or both. The agent writes the Spec of the Feature, with a `Source:` line and an `Evidence:` line under every User story, lands it in the Spec store and submits it for approval. A product owner or SME changes it where the new system should differ and approves it in the normal way:

```sh
npx skills@latest add dmarius23/agent-factory --skill extract-spec
```

## Development

One npm package, written in TypeScript. It needs Node.js 20 or later.

```sh
npm install
npm test          # all tests, with Vitest
npm run typecheck
npm run build     # writes dist/
node dist/cli/bin.js status --sample   # the command-line tool, on the built-in sample project
node dist/cli/bin.js check --sample   # what the CI of this repository runs
```

## The command-line tool

`agent-factory` reads the Project configuration of the repository it is run in (the three files of `docs/agents/`) and prints the status of the project.

```sh
agent-factory status                  # every Feature with its Feature status
agent-factory status payments         # one Feature: approvals, User stories, Tickets and Questions
agent-factory status --json           # the same, as JSON with the content of the project snapshot
agent-factory status payments --json
agent-factory status --sample         # on the sample project, invented data that ships with the package
```

### Checking the project

```sh
agent-factory check            # every problem, errors first: severity, artifact, message and link
agent-factory check --json     # the same, as one JSON document: { errors, warnings, problems }
agent-factory check --sample   # on the sample project
```

`check` lists the problems of the Project configuration as well, so run it after `/setup-agent-factory` and in CI. A problem without an artifact or a link is printed without them. Exit codes: 0 when there is no error (warnings alone do not fail it), 1 when at least one error was found, 2 when the tool could not run (see below). An error in the Project configuration is listed and gives 1; a missing configuration, a missing source, or no source at all that can be read gives 2. When only some sources cannot be read, the tool builds the project from the others, names the ones that failed, and shows Unknown where a fact is missing.

### Keeping Jira in step with git

```
agent-factory sync --dry-run   # say what Jira is behind on, and move nothing
agent-factory sync             # move each Ticket and Feature record forward in Jira
```

Git is the truth: a Ticket is in build, in review or done by the work that cites its Ticket ID. `status` and the dashboard flag every Ticket and Feature record that Jira leaves behind (the problems `ticket-status-differs-from-git` and `epic-status-differs-from-git`). `sync` moves each of them forward, one status at a time, so that Jira records every step. It never moves an issue back, never changes an approval, and leaves alone an issue that is ahead of git. It needs your Atlassian credentials like `record` does, and a Jira account that may move the issues.

`.github/workflows/sync-jira.yml` runs it after every merge to `main`. Set the repository secrets `ATLASSIAN_EMAIL` and `ATLASSIAN_API_TOKEN` (Settings, Secrets and variables, Actions) for an account that may move issues in the Jira project; without them the job says so and does nothing. A Ticket status needs a Jira transition into the next status: when the workflow offers none, `sync` says where it stopped.

### Capturing recordings

```
agent-factory record                       # reads the live project and writes .agent-factory/recordings/{jira,confluence,github}.json
agent-factory record --out=my/folder       # write the files into another folder
```

Run it in the project folder, with your own credentials (environment or the git-ignored `.agent-factory/credentials`). It reads the project like `status` does, keeps every request and answer, and writes one cleaned recording per store (`handWritten: false`, with the day it was recorded). No header is kept, and emails, account IDs, tokens and avatars are cleaned out; no credential reaches a file, a line of output or an error. A store that cannot be read is reported and the other files are still written (exit code 1). The default folder is git-ignored: review every file, copy the ones you keep to `src/stores/recordings`, and commit them.

### Opening the dashboard

```sh
agent-factory dashboard             # starts the local program, prints its address and opens it in the browser
agent-factory dashboard --no-open   # print the address only
agent-factory dashboard --port=5000 # first port to try; the default is 4777, and the next free one is used
agent-factory dashboard --sample    # on the sample project, which needs no sign-in
```

The dashboard listens on 127.0.0.1 only. Each start makes a secret, which is part of the printed address: open that address, not a bare one. The page ships built inside the package, loads nothing from outside and sends nothing anywhere. Stop it with Ctrl+C.

### Exit codes of the other commands

Exit codes of `status`: 0 when all is well, 2 when the tool could not run (no Project configuration, a problem in it, no source for a configured store, a credential that is missing, no source at all that can be read, or a name that no Feature has). The tool never prints a password or a token. A person may keep credentials as `NAME=value` lines in `.agent-factory/credentials`; the file is read only when git ignores it, and the environment wins over it.

Until the feature `stores` ships, no source is registered for any store: the tool says so and offers `--sample`.

### Pinning the version

- A project with a Node.js package file adds the tool as a development dependency (`npm install --save-dev agent-factory`) and runs it with `npx agent-factory status`. The package file pins the version.
- A project without one, for example a .NET project, records the version in `docs/agents/agent-factory.md`, in the block at the top of the file, and runs the tool through npx at that version:

  ```yaml
  agent-factory-version: 1.0.0
  ```

  ```sh
  npx agent-factory@1.0.0 status
  ```

  The package is private for now; this is the documented form for when it is published. The template for the key is `skills/setup-agent-factory/templates/agent-factory/version.yaml`.
