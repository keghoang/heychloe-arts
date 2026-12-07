# Dashboard team access

The website and MCP connector authorize all data API operations from the trusted Sites signed-in identity headers. Request bodies and author labels cannot grant a role. Published media URLs remain readable, preserving the existing public Site audience and in-chat image embedding. This is not a change to Sites ownership or source/deployment permissions.

- Reviewer: read dashboard data, annotate, approve/unapprove.
- Editor: Reviewer plus generation/worker actions, image selection, prompt editing and version operations.
- Admin: Editor plus global settings/reference artwork and team membership management.

Open `/team` to add, change or remove an email's role. Access applies when that account signs in with ChatGPT. Saving a grant does not send an email. MCP exposes `read_art_team` and `set_art_team_member` with the same Admin authorization and revision checks.

Membership is stored in the existing D1 `records` table as `settings/team-access`, with revision-checked updates and audit events. No artwork or prompt is overwritten by this feature. A first-run team without that record uses the explicit server-side `TEAM_BOOTSTRAP_ADMINS` comma-separated email configuration. No first-visitor Admin, shared access token or client-side role override exists. Once the team record exists, it is authoritative; changing the bootstrap variable does not re-add a removed member.

Deployment setup: configure `TEAM_BOOTSTRAP_ADMINS` through Sites environment settings before deploying. The original owner and explicitly requested second account are configured there, not in source defaults. Signed-in nonmembers receive403; anonymous data requests receive401. Native Sites source/hosting access remains managed by the platform separately.

Verify with `node scripts/test-team-access.mjs` and `node scripts/test-review-card.mjs`. Production verification must use real signed-in identities. Local synthetic identity headers test server logic only and do not prove a second account has signed in successfully.
