# agent-factory

Traceable delivery on top of [mattpocock/skills](https://github.com/mattpocock/skills): every commit traces to a Ticket, every Ticket to a User story of a Spec, and the status of every Feature is worked out from what the Tracker, the Spec store and the repository hold.

The work is tracked in Jira project AF and Confluence space AgentFacto. See `docs/agents/issue-tracker.md` for the conventions and `GLOSSARY.md` for the vocabulary.

## Setting up a project

The extension is set up in a repository that already uses mattpocock/skills, after its `/setup-matt-pocock-skills`. Install the setup skill the same way as the framework's skills, then run `/setup-agent-factory`:

```sh
npx skills@latest add dmarius23/agent-factory --skill setup-agent-factory
```

The skill asks where the project keeps its Tickets, its Specs and its code and who approves, then writes the Project configuration and the conventions document into `docs/agents/` and points the project's agent instructions to them.

## Development

One npm package, written in TypeScript. It needs Node.js 20 or later.

```sh
npm install
npm test          # all tests, with Vitest
npm run typecheck
npm run build     # writes dist/
```
