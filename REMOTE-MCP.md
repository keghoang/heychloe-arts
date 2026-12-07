# Connect personal accounts

Status: implementation tested locally; provider configuration and live installation are pending.

The shareable endpoint is `/remote-mcp`. It uses OAuth access tokens independently of the Sites-generated plugin. The existing `/mcp` route continues to use Sites authentication. Both use the same team membership and application logic.

Configure an established OAuth provider (for example Auth0) for authorization-code + S256 PKCE, MCP resource indicators and CIMD or dynamic client registration. Each person signs in with their own identity. No shared admin credential is distributed.

Required server configuration:

| Variable | Value |
| --- | --- |
| MCP_OAUTH_ISSUER | Exact provider issuer URL |
| MCP_OAUTH_JWKS_URL | Provider signing-key endpoint |
| MCP_RESOURCE_URL | Public HTTPS URL ending in `/remote-mcp` |
| MCP_OAUTH_AUDIENCE | Optional provider API audience; defaults to resource URL |

Access tokens must be RS256 or ES256 JWTs, issued for this audience, with `sub`, `iat`, `exp`, verified `email`, `email_verified: true` and `scope` containing `art:access`. Configure the provider to include verified email in the access token. This adapter intentionally does not guess identity from an unverified email or browser-supplied headers. Token validation alone does not grant access: add each email to the existing team settings.

The protected-resource metadata is `/remote-mcp/resource-metadata`; unauthenticated requests return its location in `WWW-Authenticate`. The issuer must publish its own authorization-server metadata. Use ChatGPT Plugins → Add custom MCP server → OAuth and this endpoint, then sign in. A directory listing is optional for manual installation.

Before deploying on Sites, confirm the public routing layer forwards Bearer authorization to this alternate route, and permits the custom OAuth provider. The existing Sites-managed `/mcp` discovery does not establish that. An independently hosted Worker can use this adapter with D1/R2 bindings; existing storage must be connected through supported hosting access rather than copied or exposed anonymously.

Deployment acceptance: install from a separate personal account, read the shared library, perform an authorized reversible action, verify a nonmember is denied, then confirm the in-chat card and its tool calls. Until those checks succeed, do not describe the connector as available to other accounts.
