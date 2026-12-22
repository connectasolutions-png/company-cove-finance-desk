<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## CobraFlow import architecture
- Keep TanStack Start and the template-pinned TanStack package versions; the owner authorized adaptation of the Vite source.
- Original screens are file routes, with the shared authenticated shell in __root; retain the source's UI and modules.
- Retain the existing raw JSON REST protocol under /api/cf-* for custom HTTP status/headers; external callbacks live under /api/public and verify their callers. Server-only code lives in src/lib/cobra/*.server.ts.
- Preserve strictNullChecks while allowing the source's indexed records and optional object shapes to avoid unnecessary rewrites during import.

## Global administration
- Keep platform administration in /administracao and /api/cf-admin; validate a confirmed caller and user_roles with the caller client before privileged work, because company roles never grant platform privileges.
- Encrypt new Evolution credentials with CF_INTEGRATION_ENCRYPTION_KEY in server-only helpers, with legacy decrypt support; return only configured flags, never credential fragments.
