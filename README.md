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
