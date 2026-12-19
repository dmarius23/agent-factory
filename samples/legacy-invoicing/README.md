# Sample legacy codebase: Invoicing

This application is invented. It is not a real system, and nothing in it comes from one: the names, rules and people are made up.

It exists so that the skills `/coverage-check` and `/extract-spec` can be checked by hand on a known case. It is C# and is only read by agents. It is never built or run, and it is left out of the build, the tests and the published package.

## What is here

- `src/`: the code, with 8 entry points over two Features, `billing` and `customers`.
- `docs/old-system.md`: the old system's document. It contradicts the code in one place, for `/extract-spec`.
- `expected-entry-points.md`: the entry points a correct run must find, in the form of the inventory table.

## Checking by hand

Run the skill on `src/`, compare the inventory it writes with `expected-entry-points.md`, then confirm it.
