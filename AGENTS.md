## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## Windows Path Quirk

The project folder name contains `&`, which breaks npm's `.cmd` shims on
Windows. All npm scripts call Astro via `node ./node_modules/astro/bin/astro.mjs`
directly — do not revert them to plain `astro` commands.

## Free-Tier Operations

- Supabase free projects pause after ~7 days of inactivity. We do NOT use
  keep-alive pings; document this limitation and the restore procedure
  (dashboard "Restore" / resume project) in the runbook instead.
- Inventory is only deducted when the business manually accepts an order.
  Orders are saved with status `awaiting_confirmation`.
