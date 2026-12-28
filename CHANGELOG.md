# Changelog

## 0.10.0 - 2026-12-28

- **DSH 0.4 compatibility.** Supports the running DSH `0.4.0-rc.1` alongside
  DSH `0.3.0-rc.4` and later 0.3 releases. The live OpenCode Go model catalog,
  managed model profiles, quota page, and key validation remain available.
- Includes the owner-authenticated key-validation fix for carriers that do not
  pass an admitted peer to the route handler.

## 0.9.0 - 2026-12-27

- **DSH 0.3 compatible manifests.** `engines.dsh` is now `^0.3.0-rc.4`
  (verified against the running 0.3.0-rc.4 installation), Node is `>=24.22.3`,
  and Schemastery is `^3.20.1`. Removed the stale DSH peer dependency that
  described `<0.3.0`.
- **Live model manager for the current OpenCode Go catalog.** Saving now
  rewrites each enabled chat model as a complete DSH `llm-pi-ai` profile:
  live display name, context window, output ceiling, text/image input and
  reasoning levels (mapping the gateway's `none` to DSH's `off`; preserving
  toggle and default metadata for display). New models no longer require the
  installed pi-ai catalog to know their ids. The managed route explicitly
  uses the documented translated OpenAI Chat Completions endpoint
  `https://opencode.ai/inference/go/openai/v1`, and preserves another
  provider's custom `api` / `baseURL` by refusing to overwrite it.
- **Sync detection and one-click full enable.** GET `/models` now reports
  `stale`, `staleIds`, `missingIds`, live model-type counts (`counts`) and the
  managed-route values. The page highlights enabled models whose stored
  metadata differs from upstream, marks non-chat models as not selectable,
  and "Enable all" enables all current chat models rather than removing the
  allowlist. Saving is serialized through `settings/mutate` with a revision
  and still emits `llm/adapters-updated` for the model picker.
- **Current catalog fields.** The page shows chat/decision/embedding types,
  reasoning defaults, zero-data-retention, training and limited-region flags,
  and monthly Go / Go Plus / Go Teams allowances. Nested prices are now read
  from the actual live schema: cached-input `read`, cache-write TTL maps
  (`30m`, `12h`, `5m`, `1h`), and per-side `when.context.gt` overrides.
  These render as base prices plus tiered price lines, not as guessed flat
  numbers. The UI keeps up to six decimals, so rates such as 0.003625 are not
  rounded away.
- **Current gateway and links.** Default gateway moves from the legacy
  `https://opencode.ai/zen/go` to `https://opencode.ai/inference/go`; usage,
  model catalog and key validation all use it. An explicitly configured
  custom gateway is left alone. Docs links point to `/docs/go/` and the
  locale titles/descriptions were refreshed for the model-management role.
- **Tests and fixtures.** A credential-free public `/v1/models` snapshot
  captured 2026-12-27 (42 models) covers normalization, nested price tiers,
  DSH profile generation, sync detection and validation of route input.
  Unit tests grew from 44 to 54 (including client rendering and save tests);
  runtime/UI verification for this release is recorded in the README.

- **Fixes "验证服务返回了异常响应" when adding any key.** The `/validate-key`
  route called `ctx.connection.admit()` with the raw Node request; that
  admission path threw inside the Web carrier, so every POST was answered with
  an empty 400 and the page refused to save even a valid Go key. The route now
  relies on the WebServer's own owner authentication (routes default to
  `auth: "required"`) and checks the admitted `peer` handed to the handler,
  which is the mechanism the quota and model routes already use.
- **Still works on carriers without route authentication.** DSH 0.2.2 authenticates
  every Web route before its handler and passes the admitted `Peer` in; 0.2.1 and
  older call the handler with `(req, res)` and authenticate nothing. The gate now
  uses the Peer when a carrier supplies one and otherwise admits the request
  through `ctx.connection.admit()` with a proper `ConnectionTrustRequest` (`url`
  as `URL`, `transport`, `method`), returning 403 if that admission fails instead
  of letting the carrier answer an empty 400. Both paths are covered by tests.

## 0.8.0

- **Multiple OpenCode Go API keys, managed in the page.** One explicitly
  labelled key field: the key is checked against the official read-only
  `/v1/usage` endpoint before anything is stored, and only a valid Go key is
  written to the DSH credential store. Keys are listed with their name (or a
  numbered fingerprint when the service returns no account metadata), and
  **Use** is the only action that rebinds `llm-pi-ai`'s
  `providers.opencode-go.apiKeyEnv`, so the model route and the quota always
  read the same key. Adding a key never switches; keys without a route yet and
  keyless routes are handled; existing credentials are never overwritten.
- **Optional aliases.** Rename a saved key in place (or clear the alias to
  restore its default name) without revalidating the key or changing the
  active account; the alias is shown for the account that is in use.
- **New host route** `POST /dsh-opencode-go-quota-settings/validate-key`,
  admitted only for an authenticated owner browser request; it returns just the
  fingerprint (and any account label the upstream supplies), never the key.
- The quota proxy now forwards only the documented `usage` windows, so account
  metadata cannot leak through it. A named credential that is missing no longer
  falls back to another key, and credential records are read for the resolved
  route only.
- Fixes: the validate button no longer overflows its row in narrow settings
  panes, and the key card no longer shows two competing inputs.

## 0.7.2

- **Saving the switches now refreshes the model picker.** The settings write
  already changed the served catalog, but an open picker kept its cached list;
  the host now also emits `llm/adapters-updated`, which the App listens to for
  exactly this refresh.

## 0.7.1

- **No more false "未配置" right after a restart.** A freshly booted engine can
  answer "no API key" for a moment while its credential store warms up; the
  page now retries that answer three times before showing it, and re-reads
  when it becomes visible again (App brought to the foreground).
- Smaller header: the long subtitle is gone and the title is one step smaller.

## 0.7.0

- **Model manager.** The read-only catalog became a manager: search, capability
  filters (all / enabled / free / vision / reasoning / tools), per-model
  enable switches, select-all / clear-all, and one save. Saving writes the
  route's model allowlist into `llm-pi-ai` (`providers.<route>.models`)
  through the settings service, so the model picker only offers what is
  switched on; "Restore catalog" removes the list again. Models the installed
  catalog cannot serve are marked and cannot be switched on.
- **Smaller page.** Tighter spacing and type, quota cards in a three-up row on
  a phone, a fixed-height key field, and the key card's duplicate copy removed.
- New host routes: `GET /models` now returns `allowList` + `enabled` (and
  `servable` per model); `POST /models` takes `{ enabled: [...] }` or
  `{ restore: true }`.

## 0.6.0

- **The plugin's own settings page is the one place in the App.** Like the
  Command Code provider and Prime Memory, the plugin now calls
  `ctx.settings.configure({ auto: false })`, so dsh-go renders the plugin's
  `settings.section` page as a full-page web island instead of a generated
  field list. Quota windows, key card, model catalog, diagnostics and all
  connection fields live on that one page again.
- **Removed the composer strip and the native panel.** The strip takes the
  App's scarcest surface for data that changes slowly; nothing of the plugin
  sits above the composer now, and the `dshGo` manifest is gone.
- **Mobile layout for the settings page.** Below 560 px the grids collapse to
  one column, inputs get a 34 px touch height and the account/key rows stack;
  the connection card gained the model-catalog cache and request-timeout
  fields so every setting is editable from the page.
- Key entry is back where it belongs: the page's own key card (credential
  store), still sharing the opencode-go model route's key.

## 0.5.0

- **Native quota on the phone (`dshGo`).** The package now declares a dsh-go
  native surface, so the App draws the quota itself instead of falling back to
  a web page: a composer strip (`5h 剩 98% · 周 99%`, warn below 30%, bad below
  10%) and a panel in the conversation's plugins tab with the three windows,
  reset times, key state and a refresh action. Both reuse the host cache behind
  the HTTP routes.
- **Dropped the `apiKey` secret field.** The dsh-go bridge does not publish a
  credential binding for plugin secrets, so the native form could only render a
  permanently "needs plugin support" row. The key is set in Settings → Models →
  OpenCode Go (native provider form) or in the plugin's web page; the panel
  reports whether it is configured.
- README documents the strip, the panel and where the key goes.

## 0.4.0

- **DSH Go native settings page.** The App's native form is generated from the
  plugin's `Config` schema, so every setting now carries a Chinese
  `description` (short title + one-line hint) and the page shows all ten fields
  labelled instead of raw keys. Rewritten after the Command Code provider's
  pattern (schema metadata first, UI second).
- **`apiKey` secret field.** A `role('secret')` sibling of the
  `credential-ref` `apiKeyEnv`; the App writes the literal to the host
  credential store, so the key can be entered natively without ever landing in
  the settings document. A literal that somehow arrives in config is honoured
  as the highest-priority source.
- **Two new settings:** `modelsCacheMs` (model catalog cache TTL) and
  `requestTimeoutMs` (timeout for the usage/models calls), both wired into the
  host caches and requests.
- **Plugin display name.** `locale/zh.json` / `locale/en.json` now provide
  `meta.title` and `meta.description`, so the App lists the plugin as
  「OpenCode GO 额度」 with a real description and the new `icon.svg` instead of
  the package name.
- README: documents what the App shows natively and what stays web-only.

## 0.3.1

- Fix the model catalog error state: a failed `/v1/models` request now shows
  the error instead of leaving the loading line under it.

## 0.3.0

- **Model catalog in Settings.** Read the official Go `GET /v1/models` through
  the host proxy and show context/output limits, modalities, tool/reasoning
  capabilities, per-1M prices, peak multipliers, and protocols. Search, sort the
  DSH default model first, and refresh manually; the host caches the catalog for
  five minutes and invalidates it when the key or endpoint changes.
- **Connection & refresh card.** Edit the gateway URL, auto-refresh interval,
  host cache TTL, `x-opencode-session` injection, and whether the model and
  diagnostics cards are shown. The card writes this plugin's own settings via
  `settings/mutate`, matching the Plugins form, and applies live.
- **Key fingerprint and console links.** Show a short SHA-256 fingerprint so
  the quota key can be compared with the model key without exposing either
  literal, plus links to the Console, Go docs, and status page.
- **Diagnostics card.** Optional troubleshooting snapshot for the key source,
  model route, session-header counters, and the last `llm/stream`; copyable as
  JSON and never containing the key literal.
- **Quota cards** now show the window's share of the monthly allowance and the
  absolute reset time alongside the countdown, and surface non-`ok` statuses.
- **Live session-header switch.** The fetch wrapper is installed once and the
  `llm/stream` handler checks the current setting per call, so the toggle works
  without re-applying the plugin.

## 0.2.1

- Add a **Sync to Models** action for an already-configured key whose model
  route is not bound yet (for example a `OPENCODE_GO_API_KEY` left by an older
  version, or a DSH sign-in record). It only writes
  `providers.<route>.apiKeyEnv`; the credential itself is untouched, so the
  user does not have to paste the key again.

## 0.2.0

- **Reuse the OpenCode GO key DSH already has.** The quota host resolves the
  same key the live `opencode-go` model route uses, in the model's own order:
  the profile's `apiKeyEnv`, the `llm-pi-ai/opencode-go` sign-in record, pi-ai's
  native `OPENCODE_API_KEY`, then this plugin's fallback `apiKeyEnv`.
  No second copy of the key is required.
- **Configure the key in Settings → OpenCode GO.** The new API-key card writes
  through the official credentials remote, to the same reference the model
  route uses. When the route has no key reference yet, it adds
  `providers.<route>.apiKeyEnv` through `settings/mutate` — the same write the
  Models page performs — and creates the OpenCode GO provider on first use.
- Saving a key (or pressing Refresh) now bypasses the host quota cache, and the
  cache is keyed by the resolved key so a changed key is observed immediately.
- `/dsh-opencode-go-quota-settings/usage` also returns a secret-free key-status
  snapshot for the settings page.
- Documentation and the settings screenshot were updated.
