# Dashboard: the run by hand before a release

The tests run on recordings and on invented projects. Before a release, one person runs the
dashboard on the live project and goes through this list. It takes about fifteen minutes. Tick each
line; write down anything that is not as described and open a Ticket for it.

You need: sign-ins to Jira, Confluence and GitHub (see the Session on the page), a clone of the
live project, and a Spec that awaits approval in a project where you may approve (or ask a
colleague to watch you in a copy of the project).

## Start

- [ ] In the project repository, run `agent-factory dashboard`. It prints an address, and the page opens in your browser.
- [ ] The footer shows the version of the package you meant to release.
- [ ] While the first load goes on, the page lists how many records each store has read.
- [ ] Run it again in another terminal: it takes the next free port and does not stop the first.
- [ ] Run `agent-factory dashboard --sample --no-open`: it prints an address and opens nothing.
- [ ] Open the address of the page without `?secret=...`: the page says the secret is missing.

## Sign-ins and sources

- [ ] Open Session: you are shown as signed in under the right name in Atlassian and GitHub.
- [ ] Every source lists a last-read time. Sign out of one system: after the next refresh a warning names it and says how to fix it, and the rest of the page still shows.

## Views, on the real size of the project

- [ ] The summary counts match `agent-factory status` for Features, in build, in review and shipped.
- [ ] The Features board has the Features you expect in each column; scroll a long column to the end.
- [ ] Filter by owner, by who acts next and by mark; show dropped Features.
- [ ] A Blocked card names the Feature and the stage it waits for.
- [ ] The map shows every dependency; pick a Feature and see only its neighbours; a circle or an unknown Feature, if any, stands out.
- [ ] The Ticket board shows the Tickets of one Feature and of all, with their pull requests. Nothing on it can be moved.
- [ ] Open the Feature page of a Feature with a Spec: the Spec reads as a document and its Mermaid diagrams are drawn.
- [ ] Traceability starts from a Ticket ID and from a commit and follows the chain both ways.
- [ ] Problems lists the problems of `agent-factory check`.
- [ ] Settings shows the Project configuration as the files say it, read-only.

## Writes (use a Spec you may approve, in a project where a mistake does no harm)

- [ ] Approve a Spec from its Feature page: the page names the version and where it will be recorded, asks to confirm, and shows the new Feature status at once. The approval is in Jira or GitHub under your name.
- [ ] Request changes without a comment: it is refused. With a comment: the author gets it where they work.
- [ ] As somebody who is not an approver: the action is not offered and the page says why.

## Freshness

- [ ] Change a Ticket status in Jira: the page shows it within the refresh interval, and the feed on the Ticket board says so.
- [ ] Hide the tab for a minute, then show it: the page reads again at once.
- [ ] "Refresh now" reads at once.

## Laptop and keyboard

- [ ] Make the window 1280 pixels wide, then 1024: the page does not scroll sideways; a board scrolls inside itself.
- [ ] With the keyboard alone: Tab, then Enter on "Skip to the view", reaches the view; every link, button and filter can be reached and used; the focus is always visible.
- [ ] In a long column or list, Tab to it and scroll it with the arrow keys and Page Down.
- [ ] On a Feature page, `/` puts the cursor in the list of Features.

## Safe and closed

- [ ] In the browser tools, the page asks only 127.0.0.1: no request goes to another host.
- [ ] From another machine, the address does not answer.

## After

- [ ] Stop the program with Ctrl+C. Nothing is left behind except `.agent-factory/`.

## How to capture recordings

The tests replay recordings, and the hand-written ones can be replaced by real ones. On the live project, with your own credentials:

- [ ] Run `agent-factory record`. It prints the files it wrote: `jira.json`, `confluence.json` and `github.json` in `.agent-factory/recordings`. A store it could not read is named, and the others are still written.
- [ ] Open each file. The header says `handWritten: false` and the day. Search it for your email, your name, your account ID, tokens and private page titles: none is left, or you edit it out.
- [ ] Copy the files you keep to `src/stores/recordings` (the folder `.agent-factory/` is git-ignored), run `npm test`, and commit them.
