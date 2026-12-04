# Nagiport Console integration

The public entry point is `ja/console-preview/login/`. The eight tabs can be used with example data while the backend is unavailable. Keep the public preview configuration empty to retain that mode.

Set `apiBase` and `loginPath` in `ja/console-preview/console-config.js` when a Nagiport backend is ready. The values are public addresses. Keep secrets and account credentials on the server. Serve the UI and API on the same origin where possible. For separate origins, permit the exact console origin in CORS, allow credentialed requests, and check that the browser can send the session cookie in that deployment.

## Login and page data

- The sign-in link navigates to `loginPath` relative to `apiBase`. The backend receives `return_to` and must validate it against its allowed console destinations before redirecting.
- The UI makes a credentialed `GET {apiBase}pages/{page}`. Return JSON after verifying the user and workspace. Return HTTP 401 for sign-in required and 403 for insufficient access. Respond without redirecting API requests to HTML.
- Supported page names are `activity`, `go`, `api`, `providers`, `controls`, `mcp`, `slack`, and `workspace-settings`.
- Include rows for the panel identifiers shown below. The optional row fields are `detail`, `value`, `percent`, `tags`, `actionLabel` and `href`. Model tags are `enabled`, `free` and `reserved`. A link needs both `actionLabel` and `href`.
- Use `actions` for buttons that need a backend workflow. Values are paths or URLs on the configured backend origin. Destinations should show the relevant authenticated flow. Opening the flow is a GET. Perform state changes inside that flow after authorization and CSRF checks.

| Page | Panel identifiers |
| --- | --- |
| Activity | usage, limits, top-models, credits, logs, audit |
| Go | subscription, models, limits |
| API | models |
| BYOK | providers |
| Controls | reservations, policies |
| MCP | servers |
| Slack | slack |
| Settings | workspace, members, service-accounts, billing, security, privacy, speed-test, account |

Example response for BYOK:

```json
{
  "version": 1,
  "workspaceName": "Example team",
  "labels": {"quota": "Go 18% used"},
  "panels": {
    "providers": [
      {"title": "Example provider", "detail": "Connected", "value": "3 models", "actionLabel": "Manage", "href": "providers/example"}
    ]
  },
  "actions": {
    "provider-key": "providers/new"
  }
}
```

The UI never asks visitors for passwords or provider credentials. Return status and masked labels from the API, and collect credentials only in the authenticated backend flow. See the action keys in `workspace.js` for additional buttons.
