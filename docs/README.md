# Docs

[Open the interactive guide](https://blood-native.org/) or [run it locally](../site/README.md) to try Tour and Counter in a browser.

For people who write apps:

- [Guide](GUIDE.md): the shape of an app, layout, screens, requests, Expo modules, motion, tests, release.
- [What an app's AGENTS.md says](../template/AGENTS.md): the same for a coding agent, in one page.

For people who change Blood Native:

- [Architecture](ARCHITECTURE.md): how a step works, the three engines, and the rules the design depends on.
- [Words](CONTEXT.md): what a view, a step, an operation and a command are.
- [Releasing](RELEASING.md): how a version goes out.
- [Contributing](../CONTRIBUTING.md): setup and tests.

## Where a page goes

Something an app author needs goes into the guide. Something about the inside goes into the architecture page. The root keeps only the files GitHub and coding agents look for there.

Blood examples in the README, the guide and the template's AGENTS.md are compiled by `npm run test:docs`. A block with `pub struct State` is checked as a whole app. The other blocks of a page are checked together, with the hidden `<!-- blood ... -->` comment of that page as their app.
