# Simple MCP connection

Implemented locally; not yet deployed. The existing live OAuth connector remains configured separately.

An existing Admin opens `/connections`, enters an existing teammate email and creates a code. Share it privately with that person. They add `/connect-mcp` in ChatGPT with API key authentication and the Bearer scheme, then enter the code. No Auth0 login or separate account is needed by the teammate. Admin code management uses the existing Sites Admin login.

Codes contain 256 random bits and expire after 90 days. They are shown only once, stored only as SHA-256 digests in D1 `records` under `mcp-keys`, and can be revoked individually. These are persistent access credentials, not six-character pairing codes. A short pairing code would need a separate one-time exchange; do not shorten persistent credentials to six characters.

Each code maps to an existing team email. Tool calls still check current team membership and role, so removing a member or changing their role applies to existing codes too. Forged client identity headers are stripped. The endpoint does not accept credentials in URLs. API-key storage is handled by the connecting client.

Test with `node scripts/test-access-codes.mjs`. Public directory submission currently has API-key limitations; this manual custom-MCP route must be tested in the target account, independently of public directory publication.
