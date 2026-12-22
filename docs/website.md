# Website and offline preview

[![Cellarium introduction on a dark background with an original cell illustration and two entry points](images/website.webp)](images/website.webp)

From `cellgemma/web`, run `bun install --frozen-lockfile` and `bun run dev`. This builds static pages and serves them on loopback. The command starts no model service. The default browser workspace is a synthetic example.

| Start here | Use it for |
| --- | --- |
| [Introduction](http://127.0.0.1:3000/about/) | Cell illustration, product tour and screenshot gallery |
| [Workspace](http://127.0.0.1:3000/) | Fictional examples, expression views, comparisons and exports |
| [Study](http://127.0.0.1:3000/study/) | Projects, notes, citations, reviewed snapshots and study tools |
| [Guides](http://127.0.0.1:3000/field-notes/) | Worked examples and data preparation |
| [Setup and methods](http://127.0.0.1:3000/how-it-works/) | Engine pairing and interpretation |
| [Privacy](http://127.0.0.1:3000/privacy/) | Local storage and optional connections |
| [Mac setup](http://127.0.0.1:3000/download/) | Requirements, installation and model choices |

## A portable introduction

Run `bun run build` and open `dist/preview.html` in a browser. Keep that filename to open on the introduction. The **Try a sample experiment** button opens the workspace, and **Open notebook** opens Study. The Mac app includes the same interface as `dist/study.html` with Study as its first page.

Each standalone file includes the code, styles, illustrations, screenshots and dependency notices. No local server is required to read the guides, compare fictional data or write notes. Internal links use fragments and support opening a new tab. External links to model cards, references and source repositories require a connection. Local storage can vary between file locations and browsers. Export a copy of each project before moving the file or changing browsers.

To keep a portable copy of a reviewed local build, run `python3 cellgemma/web/scripts/package_site.py` from the repository root with Python 3.12. This writes the two standalone files, a ZIP and a SHA-256 checksum under `cellgemma/artifacts/website/`. The script checks the local sitemap, allowed assets, license files and archived bytes. It rejects symlinks, extra files and public builds. Unzip the archive and open `preview.html` to try it. This step does not publish the website.

## Preparing an approved public build

A build is local by default. It sets `noindex` and disallows indexing in `robots.txt`. These settings do not restrict access. Keep drafts on loopback or use authenticated hosting.

1. Choose a domain you control and review the public name. Verify rights to every public image and dependency. Use only the synthetic screenshot set.
2. Set `PUBLIC_SITE_URL` to the final HTTPS origin without a path, query, credentials or fragment. Run `bun run build` to generate canonical links, social metadata, a sitemap and the static pages. The output expects the root of a domain. Use `/about/` as the product-tour link, with the working application at `/`.
3. Leave Mac download settings empty until a signed, stapled and verified release and public hosting are explicitly approved. After verification, set `PUBLIC_MAC_DOWNLOAD_URL` to an HTTPS DMG URL or a `/downloads/` path, `PUBLIC_MAC_SHA256` to the final 64-character hexadecimal digest and `PUBLIC_MAC_NOTARIZED` to `true` together. The site validates configuration syntax. Only release verification can establish that a ticket and checksum are genuine.
4. Review the generated files, links and browser checks in [AGENTS.md](../AGENTS.md). Use a static host with directory indexes and `404.html` support. Keep the content security policy, disable framing, send `X-Content-Type-Options: nosniff` and use HTTPS. Hashed assets may be cached long term. Revalidate HTML after updates.
5. The public payload is limited to the reviewed contents of `dist/`. Never expose the checkout, engine, exports, logs, credentials or private preview packages. Publishing needs separate approval.

No model weights or patient records belong on this site. The study server controls require a local page. CellGemma pairing uses a separate, authenticated companion on loopback. Users who intentionally trust a hosted build must allow its exact origin when starting the companion. A hosted page with pairing access can read results. Prefer the local workspace for private data and never put keys in URLs.
