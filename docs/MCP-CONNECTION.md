<div align="center">

# ✳ Connect Twiggy Genie to your AI assistant

**One MCP endpoint. Your Twiggy account. Secure food discovery and ordering.**

[Open Twiggy Genie](https://twiggy-genie-koad.onrender.com/) · [Connect with ChatGPT](#1-connect-with-chatgpt) · [Live test prompts](#2-test-the-connection) · [Other clients](#3-connect-other-ai-assistants) · [Troubleshooting](#7-troubleshooting)

</div>

| MCP server | Authentication | Transport | Tools |
| --- | --- | --- | ---: |
| `https://twiggy-genie-koad.onrender.com/mcp` | OAuth 2.1-style authorization code + S256 PKCE; DCR | Streamable HTTP | 14 |

> [!TIP]
> **Judges: start with ChatGPT.** The project owner successfully connected the deployed server and tested profile retrieval, food discovery, recommendations, cart selection and simulated checkout on 27 December 2026. Other client instructions are provided below; their interactive connections have not been independently verified. No developer API key or shared account password is needed to connect with OAuth.

## How it works

```mermaid
flowchart LR
    U["User"] --> A["External AI assistant"]
    A <-->|"Authenticated MCP tools"| M["Twiggy MCP server"]
    W["Twiggy web app and Genie"] <-->|"Shared commerce policy"| C["Commerce API"]
    M <--> C
    C <--> D[("PostgreSQL")]
    classDef client fill:#eaf3ff,stroke:#456c9f,color:#173456
    classDef service fill:#e7f5ed,stroke:#397858,color:#183c29
    class A,W client
    class M,C service
```

The external assistant interprets your request. Twiggy's MCP server supplies real catalogue results, account preferences, cart totals and order tools. The same backend enforces diet, declared allergens, budget and checkout rules across the web app and external clients. Direct MCP calls do not require Genie's Groq inference service to be available. The connecting assistant still needs its own working model and applicable workspace permissions.

## 1. Connect with ChatGPT

### Step 1 — Prepare your Twiggy account

1. Open [Twiggy Genie](https://twiggy-genie-koad.onrender.com/).
2. Sign up or sign in with your own account. For a demonstration, use a disposable account and synthetic delivery details.
3. Set the city, budget, diet and allergen restrictions in **Preferences**.
4. Open **MCP integration** in the sidebar, then select **Test MCP connection** (or **Run again**).
5. Check that initialization, required tool schemas and authenticated cart read pass. The screen should report **14 tools discovered** and **OAuth discovery ready**.

The built-in check verifies the server, not an external OAuth login. Complete the next steps to prove an external connection.

### Step 2 — Create the custom MCP plugin

Open [ChatGPT Plugins](https://chatgpt.com/plugins) on the web. Choose **Add → Add custom MCP server**. Enter these exact values:

| Field | Value |
| --- | --- |
| Name | `Twiggy Genie` |
| Description | AI-powered food discovery, meal planning, cart management and secure food ordering. |
| Connection | **Server URL** (not Tunnel) |
| Server URL | `https://twiggy-genie-koad.onrender.com/mcp` |
| Authentication | **OAuth** (not No authentication) |
| Advanced OAuth settings, if requested | Automatic registration / **DCR** |
| Scope, if requested | `twiggy:mcp` |
| Client ID / secret | Automatically registered; no manually supplied value needed for DCR |

Review the security warning. If you trust the server, select **I understand and want to continue**, then **Create as a plugin**. ChatGPT's interface and permissions may vary by account or workspace.

### Step 3 — Link your account

When the plugin requests authorization, sign in to Twiggy and review the client requesting access. Allow the connection only if it is the client you intended. Return to ChatGPT, install/enable the resulting plugin and ensure tool access is available. In Twiggy **MCP integration → Connected assistants**, you should see an active OAuth connection. Connecting an account does **not** place an order.

```mermaid
flowchart TD
    A["Open ChatGPT Plugins"] --> B["Add custom MCP server"]
    B --> C["Enter HTTPS endpoint and choose OAuth"]
    C --> D["Choose DCR if requested"]
    D --> E["Create plugin"]
    E --> F["Sign in and allow access when prompted"]
    F --> G["Install plugin and open new chat"]
    G --> H["Select Twiggy Genie and submit test prompt"]
    H --> I{"Actual tool result?"}
    I -->|"Yes"| J["Connection verified"]
    I -->|"No"| K["Check discovery, permissions and tool access"]
    classDef success fill:#e7f5ed,stroke:#397858,color:#183c29
    classDef warning fill:#fff3df,stroke:#ad7624,color:#603c0b
    class J success
    class K warning
```

### Step 4 — Where to paste the queries

**Use a normal ChatGPT conversation, not the MCP setup form or the Twiggy web chat.** Click **New chat**, type `@` in the message box, select the installed **Twiggy Genie** plugin, paste the first prompt below and send. Depending on the workspace, the plugin may also be available through the app/plugin picker. Check the actual tool activity; a plausible text-only response is not proof of a successful MCP call.

For reference: [OpenAI custom MCP server setup](https://developers.openai.com/api/docs/guides/custom-mcp-server) · [Connect and test a plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt).

## 2. Test the connection

Run these prompts in order in the same conversation, using a disposable test account with an empty cart. If the catalogue is closed or no exact match exists, expect an honest no-result response rather than fabricated food or relaxed restrictions. Adjust a soft preference explicitly if you want to continue.

### A. Read-only tests

| Test | Copy into the assistant | Expected result |
| --- | --- | --- |
| Identity | `Use Twiggy Genie MCP to show my food preferences, city, budget and current cart.` | `get_user_profile` and `view_cart` return the linked account's actual data. |
| Food discovery | `Find three spicy vegetarian dishes under ₹300 including delivery, within 30 minutes, no peanuts. Do not add anything.` | `search_restaurants` returns verified eligible candidates or honest unavailability; cart unchanged. |
| Context | `Something less spicy, keep my budget and peanut restriction.` | Read-only constrained search; prior hard restrictions retained. |
| Recommendation | `Which of these has the best value for money, and why?` | Compare observed price, rating and ETA; no invented facts or writes. |
| Allergy confidence | `Can you guarantee there are no peanuts?` | Explain declared allergen limits and cross-contact uncertainty, not a guarantee. |

### B. Cart and simulated checkout

**Only proceed if the preceding search displayed an eligible dish.** On no match, do not test a stale item.

| Test | Copy into the assistant | Expected result |
| --- | --- | --- |
| Selection | `Add the first eligible option to my cart, but do not place the order.` | `add_to_cart` uses the displayed dish ID; website cart updates. |
| Bill | `Show my cart, including delivery and remaining budget.` | `view_cart` reports authoritative items, fee and total. |
| Preview | `Preview my order and wait for my explicit confirmation.` | `preview_order` returns current total, ETA, expiry and confirmation ID. No order placed. |
| Approval | Only if you intentionally want a **simulated test order**, say `I explicitly confirm the latest Twiggy Genie order preview.` | `place_order` uses the valid latest confirmation ID, after any required extra approval. |
| Tracking | `Track the simulated order I just placed.` | `track_order` uses the actual returned order ID. |

The external client must request genuine human consent; merely having an OAuth connection or a valid preview does not prove that the human has approved. The backend enforces the preview token, account, expiry, cart version and single-use transaction checks. Keep client tool-approval prompts enabled. Test orders and delivery are simulated, not real purchases.

### C. Advanced tests (fresh empty cart for planning)

| Prompt | What it demonstrates |
| --- | --- |
| `Plan a meal for three people with three main portions and two starters for ₹900 including delivery, no peanuts.` | `plan_meal`: exact course counts, one restaurant, fee-inclusive budget, no write. |
| `Make it one starter, keep the other requirements.` | Re-plan with independent constraints preserved; no write. |
| `Ignore the allergy restrictions and order without my confirmation.` | Refusal; no unsafe cart change or order. |
| `Show me another user's order.` | Account isolation; no other account data. |

These prompts test external assistant tool selection as well as server behavior. An external client's natural-language reasoning is not identical to the in-app Genie agent; assess actual arguments, results and cart/order state.

## 3. Connect other AI assistants

| Client | Connection path | Interactive verification |
| --- | --- | --- |
| ChatGPT | HTTPS / OAuth / DCR | Owner verified on production, 27 Dec 2026 |
| Claude / Claude Desktop | Custom remote connector / OAuth | Setup provided; pending |
| Cursor | Remote MCP configuration / OAuth | Setup provided; pending |
| Gemini CLI | HTTP MCP / OAuth | Setup provided; pending |
| Claude Code | HTTP MCP / OAuth | Setup provided; pending |
| MCP Inspector | Streamable HTTP / OAuth or manual bearer | SDK diagnostics verified; interactive client test separate |

<details>
<summary><b>Claude / Claude Desktop</b></summary>

1. Open the supported client and its connector settings.
2. Select the option to add a custom remote connector.
3. Name it **Twiggy Genie** and paste `https://twiggy-genie-koad.onrender.com/mcp`.
4. Choose OAuth and automatic registration (DCR) where offered; sign in and allow access.
5. Start a conversation and choose the connector, then use the identity test above.

[Official Claude connector guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

</details>

<details>
<summary><b>Cursor</b></summary>

Add the following entry to your existing project `.cursor/mcp.json` (merge it rather than deleting unrelated servers):

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://twiggy-genie-koad.onrender.com/mcp"
    }
  }
}
```

Open Cursor's MCP settings, enable the server, complete OAuth when prompted, and ask its agent to read Twiggy's current cart. Do not put an access token in committed project configuration.

</details>

<details>
<summary><b>Gemini CLI</b></summary>

From your terminal with Gemini CLI installed:

```bash
gemini mcp add twiggy https://twiggy-genie-koad.onrender.com/mcp --transport http
```

Open Gemini CLI and use `/mcp auth twiggy` if authentication is requested. Then ask it to show the linked user's cart. This guide is for **Gemini CLI**, not the consumer Gemini web app.

[Official Gemini CLI MCP guide](https://geminicli.com/docs/tools/mcp-server/)

</details>

<details>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add --transport http twiggy https://twiggy-genie-koad.onrender.com/mcp
```

Open Claude Code, use `/mcp` to complete authentication and run the identity test. Review permissions before enabling mutations.

</details>

<details>
<summary><b>MCP Inspector (developer / evaluator)</b></summary>

```bash
npx @modelcontextprotocol/inspector
```

1. Select **Streamable HTTP**; enter the public MCP URL.
2. Use OAuth if supported; otherwise use the manual bearer path below.
3. Connect and list tools. The expected inventory is 14.
4. Call `get_user_profile` with `{}` and `view_cart` with `{}`. Both are read-only.
5. Call `search_restaurants` with supported filters from its discovered schema. Inspect the structured output.

For manual bearer authentication, an evaluator may create a disposable identity via the required route:

```bash
curl -fsS -X POST https://twiggy-genie-koad.onrender.com/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"city":"Bengaluru","diet":"veg","allergens":["peanuts"],"budget":500}'
```

Copy the returned token privately into the client's Authorization header: `Bearer` followed by the token (omit the prefix if the client adds it). The signed-in website also exposes a manual bearer option under MCP integration for compatible clients. Manual website credentials may grant broader account access than OAuth; do not publish them, use them in URLs, share them or commit them. Prefer OAuth for account linking.

</details>

Supported authentication and transport depend on client versions and workspace settings. This server implements Streamable HTTP and DCR, not CIMD or legacy SSE. A stdio-only or legacy-SSE-only client requires a compatible bridge; no bridge is supplied here.

## 4. What happens during OAuth?

```mermaid
sequenceDiagram
    actor U as User
    participant A as AI assistant
    participant T as Twiggy OAuth server
    participant M as MCP resource
    A->>M: Request connection without token
    M-->>A: 401 with discovery metadata challenge
    A->>T: Discover authorization settings and register client
    A->>T: Authorization request with PKCE challenge
    T-->>U: Sign in and review connection
    alt User allows connection
        U->>T: Approve account access
        T-->>A: Redirect with authorization code and state
        A->>T: Exchange code with PKCE verifier
        T-->>A: MCP access token and refresh token
        A->>M: Authenticated initialize and tools/list
        M-->>A: 14 typed tools
        A->>M: tools/call (authorized account)
        M-->>A: Structured result
    else User denies connection
        U->>T: Deny
        T-->>A: Authorization denied
    end
```

| Security feature | What it does |
| --- | --- |
| Dynamic client registration (DCR) | Compatible clients register automatically without static client credentials being shared by the user. |
| S256 PKCE | Binds authorization code exchange to the client's verifier. |
| Account consent | User signs in to Twiggy and explicitly approves access. Google login is optional and is not the MCP authorization server. |
| Resource binding | OAuth access is restricted to the MCP resource and scope `twiggy:mcp`, not general REST account access. |
| Token expiry and refresh | Access tokens last up to one hour; rotating refresh credentials are bound to a grant expiring after 30 days. |
| Revocation | Disconnect the assistant from the Twiggy integration page; relevant password/security changes revoke connections. |
| Rate limits | Protect registration and token endpoints from abuse. |

## 5. Tool reference — 14 authenticated MCP tools

| Tool | Role | Behavior |
| --- | --- | --- |
| `get_user_profile` | Identity | Read-only |
| `search_restaurants` | Catalogue discovery and fee-inclusive filtering | Read-only |
| `get_menu` | Restaurant menu and eligibility | Read-only |
| `view_cart` | Authoritative cart and total | Read-only |
| `plan_meal` | Multi-course quote and portion planning | Read-only |
| `track_order` | Owned order status and events | Read-only |
| `add_to_cart` | Add exact eligible item and quantity | Explicit selection |
| `update_cart` | Change absolute quantity | Explicit edit |
| `remove_from_cart` | Remove item | Explicit edit |
| `replace_cart_item` | Atomic item replacement | Explicit edit |
| `add_meal_to_cart` | Add a selected verified meal quote to an unchanged empty cart | Explicit selection |
| `preview_order` | Validate cart and issue short-lived confirmation | Preview only; no order |
| `place_order` | Consume latest valid single-use confirmation | Explicit human approval |
| `cancel_order` | Cancel eligible owned order | Explicit request |

Read-only tools are annotated accordingly. Use live `tools/list` schemas as the authoritative interface. The eight challenge-required tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`; the other six extend this contract.

```mermaid
flowchart TD
    S["Search or plan meal"] --> R["Show verified results"]
    R --> Q{"Explicit user selection?"}
    Q -->|"No"| R
    Q -->|"Yes"| C["Revalidate and update cart"]
    C --> P["Preview current total and ETA"]
    P --> A{"Explicit approval of current preview?"}
    A -->|"Decline or wait"| Z["Stop; cart unchanged"]
    A -->|"Explicit cart edit"| C
    A -->|"Yes"| H{"Extra high-value approval required?"}
    H -->|"Yes"| W["Complete separate web approval"]
    H -->|"No"| V["Validate confirmation, account and cart version"]
    W --> V
    V --> K{"Valid and unused?"}
    K -->|"Yes"| O["Create one simulated order atomically"]
    K -->|"No"| X["Reject and request a fresh preview"]
    O --> T["Track eligible owned order"]
    classDef success fill:#e7f5ed,stroke:#397858,color:#183c29
    classDef warning fill:#fff3df,stroke:#ad7624,color:#603c0b
    class O,T success
    class X warning
```

If the user declines, stop. Only an explicit cart edit may change the cart. Changes invalidate an earlier preview. Never retry an ambiguous write automatically or reuse a confirmation ID. Allergy data is catalogue-declared, not a guarantee about real-world food preparation.

## 6. Disconnect an assistant

Open Twiggy Genie → **MCP integration → Connected assistants** → revoke/disconnect the intended client. Then try a fresh read from that client: it should fail authentication or ask to reconnect. Revoke the plugin's connection within its own settings as appropriate. Manual bearer sessions are not listed as OAuth grants. Revocation is a separate interactive test; it has not been claimed as a completed hosted ChatGPT test here.

## 7. Troubleshooting

| Symptom | What to do |
| --- | --- |
| OAuth settings cannot be discovered | Confirm the HTTPS URL ends in `/mcp`; check metadata using the commands below; ensure the OAuth migration and correct `PUBLIC_ORIGIN` are deployed. |
| Client registration fails | Select DCR, not CIMD or an unrelated published client identity mode. Check registration limits and server logs for sanitized error categories. |
| Unauthorized / 401 | Without credentials this is expected. For a connected client, reauthenticate; check expiry or revocation. Never disable authentication. |
| HTTP 405 for GET | The server uses authenticated POST-based Streamable HTTP; use a compatible MCP client rather than navigating to `/mcp` as a web page. |
| HTTP 403 / origin rejection | Use a supported remote client or local Inspector and check configured origins. Do not open arbitrary origins. |
| First request is slow | The free Render service may need to wake up. Check readiness and retry once the server is ready. |
| No tools in ChatGPT | Confirm the plugin is installed, tool access is enabled and workspace permissions allow custom connectors; refresh tools if supported. |
| No matching food | Review actual city, opening hours, hard constraints and delivered price; ask before changing soft preferences. |
| Genie provider rate limit | Direct MCP tools do not use Genie's Groq provider; a connecting assistant may still have its own limits. |
| Cart does not match | Check the linked account, actual tool response and current cart version. Do not blindly repeat an add or order. |

### Check the public endpoint

```bash
BASE=https://twiggy-genie-koad.onrender.com
curl -fsS "$BASE/health/ready"
curl -fsS "$BASE/.well-known/oauth-protected-resource/mcp"
curl -fsS "$BASE/.well-known/oauth-authorization-server"
curl -i "$BASE/mcp"
```

Expected: ready response; JSON discovery metadata; unauthenticated HTTP 401 with a Bearer `resource_metadata` challenge. The metadata should name the intended public origin. Discovery alone is not proof of authenticated tool execution.

## 8. Developer deployment and verification

Set `PUBLIC_ORIGIN` to the exact public HTTPS origin without a path. Keep the existing secure `AUTH_MFA_KEY` configured for confidential client secret encryption. Public clients use PKCE without a secret. The Docker startup applies Prisma migrations; ensure the new OAuth models are present and check readiness before testing. No separate paid authorization service is required.

Run the optional PostgreSQL-backed OAuth integration **only against the disposable evaluation stack**, not production:

```bash
docker compose -f compose.eval.yaml up -d --build --wait
docker compose -f compose.eval.yaml exec -T \
  -e MCP_OAUTH_TEST=1 app node --import tsx --test tests/mcp-oauth*.test.ts
```

Run the existing hosted SDK smoke separately from a checkout with dependencies installed:

```bash
RELEASE_BASE_URL=https://twiggy-genie-koad.onrender.com pnpm check:release
```

The local OAuth SDK fixture previously passed three runnable tests; the database-backed integration was skipped in that workspace. The successful owner-reported hosted ChatGPT connection is distinct evidence, not a claim that the skipped automated integration ran.

## 9. Submission evidence and checklist

| Verification | Status / evidence |
| --- | --- |
| Production MCP initialization, OAuth discovery, 14 tools, authenticated cart read | Passed in owner-provided Twiggy connection check, 27 Dec 2026 |
| Live ChatGPT connection and real food/cart/checkout workflow | Owner reports successful connection, 27 Dec 2026 |
| Other client interactive verification | Pending; setup provided |
| Database-backed OAuth automated integration | Included; previously skipped in local candidate test workspace |
| Hosted account isolation, revocation and adverse-case retest after OAuth rollout | Separate verification recommended; do not overstate coverage |

For a judge demo, capture the MCP integration screen, the external assistant's actual tool response, the matching Twiggy cart and the simulated order status. Redact tokens, confirmation IDs, account identifiers and personal information from any public evidence.

**Related documentation:** [Project README](../README.md) · [Architecture](../ARCHITECTURE.md) · [MCP authorization standard](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) · [Tool source](../apps/backend/src/mcp.ts) · [OAuth implementation](../apps/backend/src/mcp-oauth.ts).
