# Connect Twiggy Genie to an MCP assistant

Use the deployed HTTPS origin plus `/mcp`. For the submission:

```text
https://twiggy-genie-koad.onrender.com/mcp
```

## OAuth (recommended)

Set `PUBLIC_ORIGIN` to the exact public HTTPS origin, without a path. Deploy the database migration before starting the updated server. The Docker entrypoint already runs Prisma migrations. Keep the existing `AUTH_MFA_KEY` configured; confidential OAuth clients use it to encrypt client secrets at rest. Public clients use PKCE without client secrets.

The MCP server advertises OAuth authorization server metadata and path-specific protected resource metadata. Use dynamic client registration (DCR), authorization code with S256 PKCE, and scope `twiggy:mcp`. The user signs in to Twiggy and explicitly approves account access. The existing Google login or password/MFA flow is reused; Google is not the MCP authorization server. The OAuth grant is separate from the web session, allows MCP access only, and expires after 30 days. Access tokens last up to one hour, refresh tokens rotate, and password/security changes revoke OAuth connections. Disconnect any connection from the MCP integration page. Never paste tokens in URLs or commit them. OAuth registration and token endpoints have rate limits.

| Client | Setup |
| --- | --- |
| ChatGPT | Plugins → Add custom MCP server, enter the URL, OAuth, automatic registration (DCR), then create and connect. |
| Claude / Claude Desktop | Connectors → Add custom web connector, enter URL, OAuth, automatic registration (DCR). |
| Cursor | Add the URL to MCP settings or `.cursor/mcp.json`, then authenticate. |
| Gemini CLI | `gemini mcp add twiggy https://twiggy-genie-koad.onrender.com/mcp --transport http`, then `/mcp auth twiggy` if requested. |
| Claude Code | `claude mcp add --transport http twiggy https://twiggy-genie-koad.onrender.com/mcp`, then `/mcp` to authenticate. |
| MCP Inspector | `npx @modelcontextprotocol/inspector`; Streamable HTTP, URL, OAuth or manual bearer header. |

Cursor example:
```json
{"mcpServers":{"twiggy":{"url":"https://twiggy-genie-koad.onrender.com/mcp"}}}
```

The consumer Gemini web app is not Gemini CLI. Support depends on client version, account and workspace permissions. A client that only supports legacy SSE or stdio requires a compatible bridge; this server uses Streamable HTTP and does not expose a legacy SSE endpoint. CIMD is not implemented; choose DCR rather than published client identity. Manual bearer credentials remain supported in clients that accept custom Authorization headers, but a manual website token is not an OAuth connection and has broader account access. Keep tool confirmations enabled.

## Safe verification

```sh
curl -fsS https://twiggy-genie-koad.onrender.com/.well-known/oauth-protected-resource/mcp
curl -fsS https://twiggy-genie-koad.onrender.com/.well-known/oauth-authorization-server
curl -i https://twiggy-genie-koad.onrender.com/mcp
```

The metadata requests return JSON and the unauthenticated MCP request returns 401 with a Bearer resource_metadata challenge. An authenticated MCP client should discover 14 typed tools. Ask it to read the current cart, then search vegetarian food below ₹300 delivered with declared peanut exclusions. Confirm the account matches Twiggy, that returned options meet the catalogue constraints, and that browsing leaves the cart unchanged. Never claim catalogue information guarantees real-world allergy safety. Cart changes and simulated orders must follow user approval and the existing preview/confirmation protocol, including separate web approval for high-value orders.

Run the optional HTTP/database OAuth integration **only** against the disposable evaluation stack:

```sh
docker compose -f compose.eval.yaml up -d --build --wait
docker compose -f compose.eval.yaml exec -T -e MCP_OAUTH_TEST=1 app node --import tsx --test tests/mcp-oauth.test.ts
```

References: [OpenAI authentication](https://developers.openai.com/plugins/build/auth), [Claude connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [Gemini CLI MCP](https://geminicli.com/docs/tools/mcp-server/), [MCP authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization).
