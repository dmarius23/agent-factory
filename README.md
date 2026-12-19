# agent-factory

Traceable delivery on top of [mattpocock/skills](https://github.com/mattpocock/skills): every commit traces to a Ticket, every Ticket to a User story of a Spec, and the status of every Feature is worked out from what the Tracker, the Spec store and the repository hold.

The work is tracked in Jira project AF and Confluence space AgentFacto. See `docs/agents/issue-tracker.md` for the conventions and `GLOSSARY.md` for the vocabulary.

## Development

One npm package, written in TypeScript. It needs Node.js 20 or later.

```sh
npm install
npm test          # all tests, with Vitest
npm run typecheck
npm run build     # writes dist/
node dist/cli/bin.js status   # the command-line tool, on the built-in sample project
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

Exit codes: 0 when all is well, 2 when the tool could not run (no Project configuration, a problem in it, no source for a configured store, a credential that is missing, a source that cannot be read, or a name that no Feature has). The tool never prints a password or a token.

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
