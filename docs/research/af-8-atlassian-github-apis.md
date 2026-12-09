# AF-8 research: Jira Cloud, Confluence Cloud and GitHub REST APIs

Facts only, no design decisions. Researched 2026-12-09.

Sources: official Atlassian docs (developer.atlassian.com, support.atlassian.com, plus Atlassian's own KB at confluence.atlassian.com where marked) and GitHub docs (docs.github.com). Every claim cites its URL.

**Source limitation.** The per-endpoint REST reference pages on developer.atlassian.com (for example `.../rest/v3/api-group-issue-search/` and `.../confluence/rest/v2/api-group-page/`) render client-side. The fetch tool saw only their navigation, and the OpenAPI JSON files it could read were cut off at about 120 KB. So endpoint parameter details that exist only in those reference pages are marked **not confirmed** below, even where the endpoint is well known. Atlassian's narrative guides, KB articles, changelogs and the readable part of the OpenAPI schemas were used instead.

---

## Answer in brief

- **Jira search.** The legacy `/rest/api/3/search` endpoint "is deprecated and has been fully removed from Jira Cloud". Use `/rest/api/3/search/jql`, which pages with `nextPageToken` instead of `startAt` (https://confluence.atlassian.com/jirakb/run-jql-search-query-using-jira-cloud-rest-api-1289424308.html, Atlassian KB).
- **Jira issue links.** Each link has `type{name,inward,outward}` plus either `inwardIssue` or `outwardIssue`. If `inwardIssue` is present, label the link with `type.inward`; for "Blocks", that label is "is blocked by". Atlassian says direction semantics are "only interpretable at the user interface level" (https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/).
- **Who changed a status, and when (Jira).** Each changelog entry has `author` ("The user who made the change"), `created` ("The date on which the change took place"), and `items[]` with `field`/`fieldId`/`fromString`/`toString`. A status change shows up as an item whose `field` is `status`. There is also a bulk changelog request (`issueIdsOrKeys`, `fieldIds` filter, `nextPageToken`) (https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json; https://support.atlassian.com/jira/kb/how-to-analyze-the-history-or-changelog-of-an-issue-in-jira/).
- **Restricting a transition in a team-managed project.** The "Restrict who can move a work item" workflow rule limits a transition to one of: the assignee, the reporter, a specific user, a role, a group, or people with a given permission. There is also a "Validate that people have a specific permission" rule (https://support.atlassian.com/jira-software-cloud/docs/available-workflow-rules-in-team-managed-projects/).
- **Concurrent Jira transitions.** If several transitions on one issue arrive at once, only one succeeds. Atlassian announced that the others would return 409 Conflict instead of 400, and that callers should retry (https://developer.atlassian.com/cloud/jira/platform/change-notice-update-in-simultaneous-transitions-issue-api/).
- **Jira webhooks.** Admin webhooks (set up in the UI or with `/rest/webhooks/1.0/webhook`) take a JQL filter, can be signed with `X-Hub-Signature` (HMAC), and are not described as expiring. Dynamic webhooks (`/rest/api/3/webhook`) are for Connect and OAuth 2.0 apps, expire after 30 days unless refreshed, and are capped at 5 per app per user for OAuth 2.0. Events include `jira:issue_created/updated/deleted` and `comment_*`. A changelog is included only on `jira:issue_updated`. Failed deliveries are retried up to 5 times (https://developer.atlassian.com/cloud/jira/platform/webhooks/).
- **Confluence page status lozenge.** The UI feature allows up to 5 statuses per space, with defaults Rough draft, In progress and Ready for review (https://support.atlassian.com/confluence-cloud/docs/add-a-status-to-your-page-or-blog/). It is exposed only through the **v1** content-state endpoints: `GET/PUT/DELETE /wiki/rest/api/content/{id}/state`, `.../state/available`, `/wiki/rest/api/content-states`, and `/wiki/rest/api/space/{spaceKey}/state/content`. No v2 equivalent was found (https://confluence.atlassian.com/aar/app-access-for-confluence-cloud-rest-apis-1369277779.html, Atlassian page).
- **Confluence native approvals.** These need Premium or Enterprise and are not available on Standard. The docs mention **no REST API** for approvals. A changelog entry dated 28 Sep 2026 says that in spaces requiring approval before publishing, direct REST updates to published pages "will return HTTP 409 Conflict" and integrations must "save changes as a draft, complete the approval, and publish the approved draft". The rollout date was still to be announced (https://support.atlassian.com/confluence-cloud/docs/request-and-manage-approvals-in-confluence/; https://developer.atlassian.com/cloud/confluence/changelog/).
- **Atlassian auth.** Classic API tokens use basic auth (email:token) against `https://<site>.atlassian.net`. **Scoped** API tokens must go through `https://api.atlassian.com/ex/jira/{cloudId}` or `/ex/confluence/{cloudId}`. Tokens expire in 1–365 days, with one year as the default. OAuth 2.0 (3LO) also must use `api.atlassian.com/ex/{product}/{cloudId}`, and its refresh tokens rotate and expire after 90 days of inactivity (https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/; https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/).
- **Atlassian rate limits.** Since 2 March 2026, Forge, Connect and OAuth 2.0 (3LO) apps are on points-based hourly quotas. The default global pool is 65,000 points/hour. **"API token traffic is not affected"** and stays under the existing burst limits: per tenant, per endpoint, per method, with a default of 100 GET/s. Jira also limits writes to a single issue: 20 per 2 s and 100 per 30 s. Over-limit calls get HTTP 429 with `Retry-After`, `X-RateLimit-*` and `RateLimit-Reason` headers (https://developer.atlassian.com/cloud/jira/platform/rate-limiting/; https://developer.atlassian.com/cloud/confluence/rate-limiting/).
- **GitHub approvals, who and when.** `GET /repos/{o}/{r}/pulls/{n}/reviews` returns reviews in chronological order, each with `user`, `state` (`APPROVED`, `CHANGES_REQUESTED`, `DISMISSED`, ...) and `submitted_at`. Merge state comes from `GET /pulls/{n}`: `merged`, `merged_at`, `merged_by`, and `mergeable`, which is `null` while GitHub computes it (https://docs.github.com/en/rest/pulls/reviews; https://docs.github.com/en/rest/pulls/pulls).
- **Finding GitHub PRs.** By branch: `GET /pulls?head=owner:branch`. By text: `GET /search/issues?q=is:pr repo:o/r "X" in:title,body`, capped at 1,000 results and 30 search requests per minute (https://docs.github.com/en/rest/pulls/pulls; https://docs.github.com/en/rest/search/search; https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests).
- **GitHub sub-issues and dependencies.** REST endpoints exist: `/issues/{n}/sub_issues` and `/parent`, and `/issues/{n}/dependencies/blocked_by` and `/blocking`. Fine-grained PATs and App tokens can call them. The docs pages carry no preview label (https://docs.github.com/en/rest/issues/sub-issues; https://docs.github.com/en/rest/issues/issue-dependencies).
- **GitHub auth and limits.** A PAT gets 5,000 requests/hour. A GitHub App installation gets at least 5,000/hour, scaling up to 12,500, or 15,000 on Enterprise Cloud. An installation token expires after 1 hour. Secondary limits: 100 concurrent requests, 900 points/min for REST, and 80 content-creating requests/min (500/hour). Over-limit calls get 403 or 429 (https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api; https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app).
- **GitHub webhooks.** `pull_request` has actions including `opened`, `synchronize` and `closed`; a merge is `closed` with `pull_request.merged == true`. `pull_request_review` has `submitted`, `edited` and `dismissed`, and exposes `review.state`. `push` has no action types. `issues` and `issue_dependencies` (`blocked_by_added` and others) also exist. Payloads can be signed with `X-Hub-Signature-256` and are capped at 25 MB (https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows; https://docs.github.com/en/webhooks/webhook-events-and-payloads).

---

## 1. Jira Cloud REST API (v3)

### 1.1 Reading issues (Q1)

- **Search endpoint.** "The legacy endpoint `/rest/api/3/search` is deprecated and has been fully removed from Jira Cloud"; migrate to `/rest/api/3/search/jql` (https://confluence.atlassian.com/jirakb/run-jql-search-query-using-jira-cloud-rest-api-1289424308.html, Atlassian KB, last modified 5 Dec 2025).
- **Pagination.** "Pagination for this endpoint now relies on the `nextPageToken` parameter instead of the deprecated `startAt` parameter." The KB examples pass `fields=key` to select fields (same KB URL).
- **Bulk changelog.** The bulk changelog response follows the same cursor model: "`nextPageToken`: Continuation token to fetch the next page. If this result represents the last or the only page, this token will be null." (https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json, schema `BulkChangelogResponseBean`).
- **Not confirmed (reference page unreadable):** `maxResults` default and maximum for `/search/jql`; the default `fields` set; the `isLast` field; the `reconcileIssues` parameter; the approximate-count endpoint. Read these from https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/ in a browser.
- **Status category.** JQL supports `statusCategory` with `IN`, `NOT IN`, `=` and `!=`, for example `StatusCategory in ("To Do","In Progress")`. `statusCategoryChangedDate` supports date comparisons. The three categories are To Do, In Progress and Done (https://support.atlassian.com/jira/kb/how-to-search-using-statuscategory-statuscategorychangeddate-function-with-jql/). Not confirmed from a readable page: that the issue's `status` field embeds a `statusCategory` object.
- **Issue links.** Links appear on the issue (the guide shows `issueLinks` from `GET /rest/api/3/issue/{issueIdOrKey}`). A single link is available at `GET /rest/api/3/issueLink/{linkId}`. Each link has `type` (`name`, `inward`, `outward`) and either `inwardIssue` or `outwardIssue`. "the semantics of each direction is only interpretable at the user interface level and not at the API level". If the link has `inwardIssue`, label it with `type.inward`. In the guide's example, THING-1 has "Blocks" links with `inwardIssue` FEAT-1 and FEAT-3, so THING-1 "is blocked by" them (https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/). The "Blocks" defaults are outward "blocks" and inward "is blocked by". An admin can reverse them, which then makes the history and the link panel disagree (https://support.atlassian.com/jira/kb/jira-issue-links-are-showing-the-opposite-information-between-the-issue-history-and-the-issue-panel-for-the-blocks-link-type/).
- **Description and comments (ADF).** "the text in issue comments and in `textarea` custom fields is stored as ADF". ADF is a JSON tree of block and inline nodes with marks (https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/). The `Comment` schema says `body` is "The comment text in Atlassian Document Format". It also has `created`, `id`, and `visibility` ("The group or role to which this comment is visible") (https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json). Not confirmed on a readable page: that the v3 `description` is ADF. It is not mentioned on the ADF page.
- **Parent (Epic).** In issue changelogs, reparenting (epic link or subtask parent) is recorded as `IssueParentAssociation`, "already used in team-managed projects". The older `Epic Link`/`Parent` changelog values are deprecated (https://developer.atlassian.com/cloud/jira/platform/deprecation-notice-issue-reparenting-changelogs/). Not confirmed from a readable page: the shape of the `parent` field on an issue.

### 1.2 Transitions (Q2)

- **Endpoint.** `POST /rest/api/3/issue/{issueIdOrKey}/transitions` performs a transition. Simultaneous transitions on one issue are not supported: "only one of those transitions will succeed". Atlassian announced that the losing calls would get 409 Conflict instead of 400 and should retry, "no earlier than May 4, 2020" (https://developer.atlassian.com/cloud/jira/platform/change-notice-update-in-simultaneous-transitions-issue-api/).
- **Not confirmed (reference page unreadable):** the exact request and response of `GET .../transitions`, i.e. the list of transitions available to the calling user with ids, and the POST body `{"transition":{"id":...}}`.
- **Team-managed restrictions.** Team-managed workflows offer the rule **"Restrict who can move a work item"**: "This rule helps ensure only the right people can move a work item at a particular point in your team's process". It can allow the assignee, the reporter, a specific user, anyone with a specific role, members of a group, or anyone with specific permissions. Other rules are "Validate that people have a specific permission", "Restrict to when a work item has been through a status", "Restrict to when a work item is a specific value", "Copy the value of one field to another", "Update a work item field" and "Assign a work item to someone" (https://support.atlassian.com/jira-software-cloud/docs/available-workflow-rules-in-team-managed-projects/). The page does not say whether the rules depend on the plan.
- **Company-managed comparison.** Company-managed projects restrict transitions with conditions in the workflow editor, for example "Restrict workflows based on user groups" (https://support.atlassian.com/jira-cloud-administration/docs/restrict-workflows-based-on-user-groups/; only the title was seen, the page was not read in detail).

### 1.3 Changelog: who changed status, and when (Q3)

- **Schema.** `Changelog` is "A log of changes made to issue fields". Its fields are `author` ("The user who made the change"), `created` ("The date on which the change took place"), `id`, `historyMetadata` and `items`. `ChangeDetails` has `field`, `fieldId`, `fieldtype`, `from`, `fromString`, `to` and `toString`. The schema also says: "Changelogs related to workflow associations are currently being deprecated." (https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json).
- **Bulk request.** `BulkChangelogRequestBean` takes `issueIdsOrKeys`, `fieldIds` ("List of field IDs to filter changelogs"), `maxResults` and `nextPageToken` (same URL). Not confirmed: the endpoint path, believed to be `POST /rest/api/3/changelog/bulkfetch`.
- **KB example.** An Atlassian KB reads history `created` and `items[].field/fromString/toString` from `issue?expand=changelog`, and status changes appear as `status` items (https://support.atlassian.com/jira/kb/how-to-analyze-the-history-or-changelog-of-an-issue-in-jira/).
- **Not confirmed:** that `author` is a `UserDetails` object containing `accountId`. The schema references `UserDetails` but its definition was beyond the readable part. Also not confirmed: the parameters of the per-issue `GET /rest/api/3/issue/{key}/changelog`, and the cap on `expand=changelog` (the KB on this was blocked by robots).

### 1.4 Add a comment (Q4)

- The `Comment` body is ADF in v3, and `visibility` can be set on create (https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json).
- Not confirmed: the endpoint path, believed to be `POST /rest/api/3/issue/{issueIdOrKey}/comment`. It sits on the unreadable reference page.

### 1.5 Webhooks (Q5)

All points from https://developer.atlassian.com/cloud/jira/platform/webhooks/:

- **Ways to register:**
  - The Jira admin UI (admin webhooks).
  - A Connect app descriptor.
  - Dynamic `POST /rest/api/3/webhook`, for Connect and OAuth 2.0 apps.
  - `/rest/webhooks/1.0/webhook`, for non-Connect integrations. Connect apps cannot use it.
- **Limits:**
  - Connect apps: "A maximum of 100 webhooks per app per tenant".
  - OAuth 2.0 apps: 5 webhooks per app per user on a tenant.
  - Dynamic webhooks expire after 30 days. `PUT /rest/api/3/webhook` extends them another 30 days.
  - Dynamic JQL supports only `issueKey`, `project`, `issuetype`, `status`, `priority`, `assignee`, `reporter`, `issue.property` and `cf[id]`, with `=`, `!=`, `IN` and `NOT IN`.
  - Admin webhooks take an arbitrary JQL `filters` value (example: "Project = JRA AND resolution = Fixed"). The page does not say they expire.
- **Events:**
  - Issues: `jira:issue_created`, `jira:issue_updated`, `jira:issue_deleted`.
  - Comments: `comment_created`, `comment_updated`, `comment_deleted`.
  - Links: `issuelink_created` and `issuelink_deleted`. These are not in the dynamic-supported list.
  - Others: worklog, attachment, project, version, sprint, board, user and filter events.
  - The changelog is included only on `jira:issue_updated`.
  - Workflow post-function webhooks are a separate mechanism, so a webhook that also listens for events can fire twice on a transition.
- **Delivery:** Up to 5 retries, 5–15 minutes apart, on 408, 409, 425, 429, 5xx, connection failure or timeout. Use `X-Atlassian-Webhook-Identifier` to drop duplicates. Atlassian also documents a "Get failed webhooks" operation.
- **Security:**
  - Admin webhooks with a secret send `X-Hub-Signature` (HMAC of the payload).
  - Connect webhooks are signed with the app's `sharedSecret`.
  - OAuth 2.0 webhooks use a bearer token signed with the client secret.
- **Not confirmed:** which permission an API-token caller needs to register an admin webhook via REST. The page names none.

---

## 2. Confluence Cloud REST API

### 2.1 Page body, versions, draft vs published (Q6)

- **Approval-required spaces (28 Sep 2026 changelog).** In spaces that require approval before publishing, `PUT /wiki/rest/api/content/{id}`, `PUT /wiki/api/v2/pages/{id}` and `PUT /wiki/api/v2/pages/{id}/title` against a published page "will return HTTP 409 Conflict". "Integrations must save changes as a draft, complete the approval, and publish the approved draft." Atlassian will update the entry "with the rollout date before enabling the change" (https://developer.atlassian.com/cloud/confluence/changelog/).
- **v1 versions.** These endpoints exist: `GET/POST /wiki/rest/api/content/{id}/version` and `GET/DELETE .../version/{versionNumber}` (https://confluence.atlassian.com/aar/app-access-for-confluence-cloud-rest-apis-1369277779.html, Atlassian list of endpoints affected by app access rules).
- **v1 shared drafts.** The official v1 Postman collection documents "Publish shared draft" (`PUT /wiki/rest/api/content/blueprint/instance/{draftId}`) with a `status` parameter for the draft (https://developer.atlassian.com/cloud/confluence/confcloud.1.postman.json).
- **Not confirmed (v2 reference unreadable):**
  - `GET /wiki/api/v2/pages/{id}` parameters: `body-format` (`storage` / `atlas_doc_format`), `get-draft`, `status` (`current` / `draft` / ...), and version parameters.
  - `GET /wiki/api/v2/pages/{id}/versions`.
  - Whether one user can read another user's unpublished draft via the API. No Atlassian doc stating this either way was found.

### 2.2 Page status lozenge / content state (Q7)

- **UI feature.** "Content statuses are only available in the cloud editor". Suggested defaults are Rough draft, In progress and Ready for review. A space can have up to five statuses in total, each a colour plus a label of up to 20 characters. Space admins can switch statuses off or block custom ones. Anyone with edit permission can set a status. Viewers see the status of a page or blog only after it is published (https://support.atlassian.com/confluence-cloud/docs/add-a-status-to-your-page-or-blog/).
- **API.** Atlassian lists these v1 content-state operations among the APIs blocked by app access rules:
  - `GET/PUT/DELETE /wiki/rest/api/content/{id}/state`
  - `GET /wiki/rest/api/content/{id}/state/available`
  - `GET/PUT /wiki/rest/api/content-states`
  - `POST /wiki/rest/api/content-states/delete`
  - `GET /wiki/rest/api/content-states/task/{taskId}`
  - `GET /wiki/rest/api/space/{spaceKey}/state/content`

  The page shows them as anchors such as `api-wiki-rest-api-content-id-state-get` (https://confluence.atlassian.com/aar/app-access-for-confluence-cloud-rest-apis-1369277779.html). The group's reference page is https://developer.atlassian.com/cloud/confluence/rest/v1/api-group-content-states/, which was unreadable.
- **No v2 equivalent found.** The v2 "restriction-state" endpoints added 14 Oct 2026 (`GET /wiki/api/v2/{content-type}/{id}/restriction-state`) concern permissions, not the status lozenge (https://developer.atlassian.com/cloud/confluence/changelog/).
- **Not confirmed:** whether the v1 content-state API is formally deprecated, and its exact request body and `status` (draft/current) parameter.

### 2.3 Inline and footer comments (Q8)

- **v2 endpoints exist:**
  - `GET /pages/{id}/inline-comments`
  - `GET /pages/{id}/footer-comments`
  - `GET/POST /inline-comments` and `/footer-comments`
  - `GET/PUT/DELETE /inline-comments/{comment-id}` and `/footer-comments/{comment-id}`
  - `GET .../{id}/children`

  (Anchors on https://confluence.atlassian.com/aar/app-access-for-confluence-cloud-rest-apis-1369277779.html; group reference https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-comment/, unreadable.)
- **Not confirmed from an allowed source:** a `resolution-status` filter on inline comments and a resolved/open field in the response. A thread on Atlassian's developer community mentions a `resolution_status=open` parameter (https://community.developer.atlassian.com/t/resolved-inline-comments-being-returned-by-api-when-parameter-resolution-status-open-is-requested/88676). That forum is outside the allowed domains, so it is listed only as a lead.

### 2.4 Native page approvals (Q9)

- **Plans.** Premium and Enterprise only. "If you downgrade to Confluence Standard or Free, existing approval statuses such as In review and Approved no longer appear on your pages."
- **Flow.** The requester picks approvers and an optional due date. Approvers choose **Approve** or **Request changes**. The page activity log records who requested and who approved. Space admins can require approval before publishing and can limit approvers to a list of up to 5 people.
- **API.** "The page doesn't mention any API, automation, or webhook support for approvals." (https://support.atlassian.com/confluence-cloud/docs/request-and-manage-approvals-in-confluence/).
- **No REST API documented.** None was found in the Confluence changelog either. The only API-related mention is the 409 behaviour in 2.1 (https://developer.atlassian.com/cloud/confluence/changelog/).

### 2.5 Labels (Q10)

- **v1.** `GET/POST /wiki/rest/api/content/{id}/label`, `DELETE /wiki/rest/api/content/{id}/label` and `DELETE .../label/{label}` exist (https://confluence.atlassian.com/aar/app-access-for-confluence-cloud-rest-apis-1369277779.html).
- **v2.** Read-side label endpoints appear (`/labels/{id}/blogposts`, `/labels/{id}/attachments`) (same URL). Not confirmed: `GET /wiki/api/v2/pages/{id}/labels`, and whether v2 has any label write endpoint.

---

## 3. Atlassian auth and limits

### 3.1 Auth options (Q11)

- **Basic auth with an API token.** Use email plus API token, Base64 encoded, in `Authorization: Basic`. Atlassian recommends it for "simple scripts and manual calls"; apps should use OAuth 2.0 (3LO), Forge or Connect (https://developer.atlassian.com/cloud/jira/platform/basic-auth-for-rest-apis/).
- **Scoped vs unscoped API tokens.** Tokens can be created with or without scopes, and scoped is recommended. Unscoped tokens call `https://mysite.atlassian.net` directly. Scoped tokens: "You need to call the Atlassian API to use API tokens with scopes", i.e. `https://api.atlassian.com/ex/jira/{cloudId}` or `https://api.atlassian.com/ex/confluence/{cloudId}`. Expiry is 1–365 days, one year by default, and 365 days at most (https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/). The Confluence KB example uses `curl --user '<email>:<scoped_api_token>'` against `https://api.atlassian.com/ex/confluence/<cloudid>/wiki/rest/api/...` (https://support.atlassian.com/confluence/kb/scoped-api-tokens-in-confluence-cloud/).
- **OAuth 2.0 (3LO).**
  - Authorization-code grant only, via `auth.atlassian.com/authorize` and `/oauth/token`.
  - "Requests that use OAuth 2.0 (3LO) are made via `api.atlassian.com`", in the form `https://api.atlassian.com/ex/jira/{cloudid}/{api}` (or `/ex/confluence/`).
  - Get the cloudid from `GET https://api.atlassian.com/oauth/token/accessible-resources`.
  - `offline_access` returns rotating refresh tokens, which expire after 90 days of inactivity.
  - The user's own permissions still bound what the app can do.

  (https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/)

### 3.2 Rate limits (Q12)

From https://developer.atlassian.com/cloud/jira/platform/rate-limiting/ and https://developer.atlassian.com/cloud/confluence/rate-limiting/:

- **Scope.** Points-based hourly quotas apply to Forge, Connect and OAuth 2.0 (3LO) apps, enforced from 2 March 2026. "API token traffic is not affected" and stays under burst limits.
- **Cost.** 1 base point per request, plus 1 per core object or 2 per identity object. Writes cost 1. Example: `GET /rest/api/3/issue/ABC-123` costs 2 points.
- **Quota pools.**
  - Tier 1 global pool: 65,000 points/hour.
  - Tier 2 per-tenant pool, after Atlassian review: Standard is 100,000 + 10 × users, capped at 500,000.
  - Quotas reset each UTC hour. "There is no gradual throttling."
- **Burst limits (Jira).** Per tenant, per endpoint, per method. Defaults: GET 100/s, POST 100/s, PUT 50/s, DELETE 50/s. Example override: `GET /issue/{key}` at 150/s.
- **Per-issue write limits (Jira).** 20 writes per 2 s and 100 per 30 s.
- **Burst limits (Confluence).** Extra burst protection on Permissions, Search and Admin endpoints.
- **429 headers.**
  - `Retry-After` (seconds).
  - `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` (ISO 8601), `X-RateLimit-NearLimit`.
  - `RateLimit-Reason`, for example `jira-burst-based`, `jira-per-issue-on-write` or `jira-quota-global-based`.
  - Beta headers `Beta-RateLimit*` are informational only.
- **Guidance.** Retry idempotent requests with exponential backoff and jitter.
- **Inconsistency on the Jira page.** One guidance line says "10 requests/second for GET endpoints", which contradicts the 100/s table.

---

## 4. GitHub REST API

### 4.1 Pull requests and reviews (Q13)

- **List PRs.** `GET /repos/{owner}/{repo}/pulls` takes:
  - `state`: open, closed or all.
  - `head`: `user:ref-name` (filters by branch).
  - `base`, `sort`, and `per_page` (max 100).

  (https://docs.github.com/en/rest/pulls/pulls)
- **Get a PR.** `GET /repos/{owner}/{repo}/pulls/{pull_number}` returns `mergeable` as true, false or null. Null means "GitHub has started a background job to compute the mergeability", so retry later. The response example includes `merged`, `merged_at`, `merged_by`, `mergeable_state` and `merge_commit_sha` (https://docs.github.com/en/rest/pulls/pulls).
- **Reviews.** `GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews`: "The list of reviews returns in chronological order". `per_page` max is 100. Examples show `state` values `APPROVED`, `CHANGES_REQUESTED` and `DISMISSED`, plus `user`, `commit_id` and `author_association`. `PENDING` reviews do not include `submitted_at`. Create-review events are `APPROVE`, `REQUEST_CHANGES` and `COMMENT`. Listing needs "Pull requests: read" (https://docs.github.com/en/rest/pulls/reviews).
- **Search.** `GET /search/issues?q=...` returns up to 1,000 results per search and 100 per page. Authenticated: 30 requests/min for search (except code search). Unauthenticated: 10/min. Has an `advanced_search` parameter (https://docs.github.com/en/rest/search/search). Qualifiers: `is:pr`, `in:title,body`, `head:<branch-prefix>`, `base:`, `is:merged`, `review:approved`, `repo:owner/name` (https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests).

### 4.2 Commits (Q14)

- **List commits.** `GET /repos/{owner}/{repo}/commits` takes `sha` (branch or SHA), `path`, `author`, `committer`, `since`, `until` and `per_page` (max 100). Each item has `commit.message`, `commit.author` and `commit.committer` (name, email, date) (https://docs.github.com/en/rest/commits/commits).
- **Compare.** `GET /repos/{owner}/{repo}/compare/{BASE...HEAD}`: up to 250 commits without pagination, files on the first page only (max 300), and commits in chronological order (same URL). Not confirmed from the readable part: the `ahead_by`, `behind_by` and `status` fields.
- **PRs for a commit.** `GET /repos/{owner}/{repo}/commits/{commit_sha}/pulls` returns the merged PR that introduced the commit to the default branch. Given a branch name, it lists that branch's open or merged PRs (same URL).

### 4.3 Sub-issues and dependencies (Q15)

- **Sub-issues:**
  - `GET /repos/{o}/{r}/issues/{n}/parent`
  - `GET/POST .../issues/{n}/sub_issues`
  - `DELETE .../issues/{n}/sub_issue`
  - `PATCH .../sub_issues/priority`

  Reads need "Issues: read" and writes need "Issues: write". Works with App installation tokens, App user tokens and fine-grained PATs. A sub-issue must have the same repository owner as its parent (https://docs.github.com/en/rest/issues/sub-issues).
- **Dependencies:**
  - `GET/POST /repos/{o}/{r}/issues/{n}/dependencies/blocked_by` (POST body `issue_id`)
  - `DELETE .../dependencies/blocked_by/{issue_id}`
  - `GET .../dependencies/blocking`

  `per_page` max is 100. Writes may trigger secondary rate limits (https://docs.github.com/en/rest/issues/issue-dependencies).
- **GA status.** Neither page carries a preview label; the docs show API version 2026-03-10 as latest. docs.github.com gives no explicit "GA" statement or date.
- **Issues include PRs.** "Issues" endpoints "may return both issues and pull requests"; tell them apart by the `pull_request` key (https://docs.github.com/en/rest/issues/issues).

### 4.4 Auth and rate limits (Q16)

- **Fine-grained PAT.**
  - Tied to one resource owner (a user or an org), scoped to all or selected repos, with per-permission read/write.
  - Default expiry is 30 days. Infinite lifetime is allowed unless org policy caps it.
  - An org may require approval; until then the token "will only be able to read public resources".
  - Up to 50 fine-grained tokens per account, and some features unsupported (e.g. Checks API).
  - GitHub says that for "long-lived integrations, you should use a GitHub App".

  (https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- **GitHub App.** Can "act independently of a user", uses short-lived tokens, has rate limits that scale with repos and users, and has "built-in, centralized webhooks" (https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/deciding-when-to-build-a-github-app). Installation token: create a JWT, then `POST /app/installations/{id}/access_tokens`. "The installation access token will expire after 1 hour". It can be narrowed to up to 500 repos and a subset of permissions (https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app).
- **Primary limits.**
  - Unauthenticated: 60/hour.
  - PAT: 5,000/hour.
  - App installation: at least 5,000/hour, scaling, "cannot increase beyond 12,500"; 15,000 on Enterprise Cloud orgs.
  - `GITHUB_TOKEN`: 1,000/hour per repo.
- **Secondary limits.** 100 concurrent requests, 900 points/min for REST, 90 s CPU per 60 s, 80 content-creating requests/min and 500/hour.
- **Headers.** `x-ratelimit-limit/remaining/used/reset/resource`, and `retry-after` on secondary limits. Exceeding a limit returns 403 or 429.

  (https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)

### 4.5 Webhooks (Q17)

- **Activity types:**
  - `pull_request`: assigned, unassigned, labeled, unlabeled, opened, edited, closed, reopened, synchronize, converted_to_draft, locked, unlocked, enqueued, dequeued, milestoned, demilestoned, ready_for_review, review_requested, review_request_removed, auto_merge_enabled, auto_merge_disabled.
  - `pull_request_review`: submitted, edited, dismissed.
  - `issues`: opened, edited, deleted, transferred, pinned, unpinned, closed, reopened, assigned, unassigned, labeled, unlabeled, locked, unlocked, milestoned, demilestoned, typed, untyped, field_added, field_removed.
  - `push`: no activity types.
- **Merges and review state.** "To run a workflow when a pull request merges, use the `pull_request` `closed` event type" and check `pull_request.merged == true`. Review state is in `review.state`, e.g. `'approved'`.

  (https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows; these are the Actions docs, and the types mirror the webhook actions)
- **`issue_dependencies` event.** "occurs when there is activity relating to issue dependencies, such as blocking or blocked-by relationships". Action seen: `blocked_by_added`. Needs Issues read. Available to repos, orgs and Apps.
- **Payloads and signatures.** Payloads are capped at 25 MB. The `X-GitHub-Event` header names the event. `X-Hub-Signature-256` is an HMAC-SHA256 of the body when a secret is set.

  (https://docs.github.com/en/webhooks/webhook-events-and-payloads)

---

## Not confirmed / gaps

- **Jira reference pages unreadable.** These Jira details sit only on the reference pages, which the fetch tool could not read (they render client-side):
  - `/rest/api/3/search/jql`: `maxResults` default and maximum, default `fields`, `isLast`, `reconcileIssues`, and the approximate-count endpoint.
  - Exact request and response shapes for `GET/POST /issue/{key}/transitions`.
  - `GET /issue/{key}/changelog` parameters and the `expand=changelog` cap.
  - The comment POST path.
- **Jira changelog author.** That the changelog `author` carries `accountId`: the `UserDetails` schema was beyond the readable part of the spec. This is very likely, but not confirmed.
- **Jira bulk changelog path.** The path of the bulk changelog endpoint (believed to be `/rest/api/3/changelog/bulkfetch`) is not confirmed; only its request and response schemas are.
- **Jira ADF description and parent field.** That the v3 issue `description` is ADF (the ADF page names comments and textarea fields only), and the shape of the issue `parent` field, are not confirmed.
- **Jira team-managed workflow rules on Standard.** No plan restriction is stated, so availability on the Standard plan is not confirmed.
- **Jira webhook permission.** Which permission an API-token caller needs to create an admin webhook via `/rest/webhooks/1.0/webhook` is not confirmed.
- **Confluence v2 page parameters.** `body-format` values, `get-draft`, `status` values, the versions endpoint, and whether another user's draft can be read are not confirmed from docs.
- **Confluence inline comment resolution.** The resolved/open filter or field on inline comments in v2 is not confirmed from an allowed source (only a community-forum lead).
- **Confluence content-state API.** Whether the v1 content-state API is deprecated or slated for removal, and its body format, are not confirmed. No v2 replacement was found.
- **Confluence approvals.** No approvals REST API is documented. The rollout date of the 409 "approved drafts" enforcement was still to be announced as of the changelog entry.
- **Confluence v2 labels.** v2 page-label read and write endpoints are not confirmed (only v1 label read/write and v2 `/labels/{id}/...` reads).
- **Atlassian API-token burst limits.** The exact burst limits for API-token (non-app) traffic are not confirmed; the pages say only "existing burst limits".
- **GitHub sub-issues and dependencies.** Formal "GA" status of the sub-issues and issue-dependencies REST APIs is not confirmed (no preview label on the pages). Sub-issue count and nesting limits are not stated in the REST docs. The `sub_issues` webhook event and the full `issue_dependencies` action list were not visible.
- **GitHub compare fields.** The `ahead_by`, `behind_by` and `status` fields of the compare response were not visible in the fetched part of the page.
