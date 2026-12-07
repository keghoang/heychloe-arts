# Hey Chloe Arts

Source for the Hey Chloe artwork review connector and its companion dashboard. The connector exposes a stateless MCP endpoint at `/mcp`, with an in-chat review card, A/B image review, annotations, approvals, prompt provenance, generation jobs and four options per generation version.

## Source map
- `lib/dashboard/agent-mcp.js`: MCP discovery, worker tools and request dispatch.
- `lib/dashboard/review-mcp.js`: review tools, reference-image attachments and team tools.
- `lib/dashboard/server.js`: shared website/connector data API.
- `lib/dashboard/business.js`: artwork, notes, versions, frozen prompts and job rules.
- `lib/dashboard/review-template.html`, `review-client.js`: review card source.
- `lib/dashboard/team-access.js`, `team-page.js`, `public/team*.js`: shared team authorization and Admin UI.
- `db/`, `drizzle/`: D1 schema. Artwork bytes live in R2, not Git.

## Development
Requires Node22.13 or newer. Install with `npm ci`, run `node scripts/setup-local.mjs` to create an ignored local hosting configuration, run `npm test`, and build with `npm run build`. The framework/build helpers are included. Set your own real Sites project ID before deploying. Some Sites-specific local preview capabilities require the Sites runtime.

Deploy through Sites with D1 binding `DB`, R2 binding `BUCKET` and MCP capability enabled. Configure your own project identity using `hosting.example.json` as a reference for `.openai/hosting.json`. Keep that installation's credentials and runtime data outside this repository. The migration files define the schema; populate your own library through an authorized administrative/import workflow. The empty `catalog.json` and `pose-index.json` are placeholders for installation-specific catalog/reference metadata, so this source checkout is not a copy of the production library.

## Team access
For the durable equipment board, equipment records and exercise mappings, see [EQUIPMENT.md](EQUIPMENT.md). The board and initial records/reference photos are live in Site version110.
For a code entered once in ChatGPT, see [ACCESS-CODES.md](ACCESS-CODES.md). The Admin code-management page and API-key endpoint are implemented and tested locally, pending deployment.
For the standard OAuth remote connection route and its remaining deployment requirements, see [REMOTE-MCP.md](REMOTE-MCP.md). This route is tested locally but is not yet configured or verified on the live service.

Set server-side `TEAM_BOOTSTRAP_ADMINS` to a comma-separated list of initial Admin emails through Sites environment configuration. Sign in with ChatGPT, then use `/team` to manage Reviewer, Editor and Admin membership. Once membership is saved to D1, that record is authoritative. See [TEAM-ACCESS.md](TEAM-ACCESS.md).

Authentication relies on Sites-verified identity headers. Do not expose this Worker behind an arbitrary proxy that trusts client-supplied `oai-authenticated-user-*` headers. A non-Sites deployment needs an equivalent trusted authentication boundary before it is safe to use.

## Scope of this publication
This is a public source repository, not an export of hosted database rows, generated artwork, equipment photos, environment values, tokens or source-repository credentials. It has a fresh Git history. Publishing here does not transfer the existing Site, replace its source repository, deploy another copy or grant Sites hosting ownership. Third-party notices included with source files remain in place; no new license grant is added by this export.
