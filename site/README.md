# Blood Native guide

From the checkout run these commands.

```sh
cd site
npm ci
npm run build
npm test
npm start
```

Open http://127.0.0.1:49411/. The static output is in site/dist. The Node.js generator builds the landing page from home.html and the gallery from examples.html. It creates one HTML page and Markdown file per topic from docs/GUIDE.md and the Markdown files here. Pagefind indexes the guides. The gallery uses native screenshots from site/screens. Capture replacements using the iOS Simulator or Android emulator, retaining the platform and example names.

For a smoke test, switch between all three screens on both platforms. Confirm the image and caption change. Search for Motion and repeat on a narrow screen.

The visual reference is [Angular Native](https://ng-native.com/). Geist and JetBrains Mono come from Fontsource. Both font licenses are included in the build.

## Publish

Install the Cloudflare CLI with `npm install -g wrangler@4` and sign in with `wrangler login`. After building and testing, run `wrangler deploy` from this directory with the Cloudflare account that owns blood-native.org. The Worker serves the static files, redirects www to the main host and offers Markdown at /index.md or via an explicit Accept preference on / and each /guide/<topic>/ page. Check the canonical link, /robots.txt, /sitemap.xml and /llms.txt after deployment. Select Android and Counter and resize across 890px. The same screenshot should remain selected.
