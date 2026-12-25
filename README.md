# TSd v1

`@tinyland/tsd` is a typed translation catalogue, built at compile time,
with helpers for SvelteKit and components for Svelte. It grew out of PHR's
catalogue (healthy-neighborhoods `src/lib/i18n`) and serves xoxd.ai, PHR and the translator's UI. TSd 0.2.0,
which translated pages at run time, is in `archive/v0`. Linear: TIN-8889.

| Part | Entry | Holds | Needs |
| --- | --- | --- | --- |
| Core | `@tinyland/tsd/core` | `createCatalogue`, the typed `t()`, plurals, `parts()`, review state, locale resolution, paths, the locale table with `dir`, pinned day forms and month names, pseudolocales | nothing |
| Root | `@tinyland/tsd` | the same exports as the core | nothing |
| Kit | `@tinyland/tsd/kit` | `localeHandle`, `localeMatcher`, `localeEntries` | nothing at run time. Its types fit `@sveltejs/kit` ^3 |
| Svelte | `@tinyland/tsd/svelte` | `Bdi`, `LocaleSwitcher`, `i18nContext` | the `svelte` ^5.57 peer |
| CLI | `tsd draft`, `@tinyland/tsd/cli` | lists missing keys and fills them through a translate provider | Node |

## Entries

A server or a worker imports `@tinyland/tsd/core`. Its import graph stays
inside `src/core`: `test/core-graph.test.ts` resolves every import reachable
from the entry, in `src/` and in the committed `dist/`, and fails if one
leaves that folder. `//:core_pkg_test` loads the core, the root, the Kit
helpers and the draft command from a `node_modules` that holds this package
and no other.

The package root re-exports the core. An existing `import ... from
'@tinyland/tsd'` keeps working and gets the same objects. New server code
names `/core`, so the import says what it depends on.

`package.json` declares one peer, `svelte` ^5.57, for the Svelte entry. It
declares no dependency. Version 1.0.0 also declared `@sveltejs/kit` as an
optional peer. No file here imports Kit, so 1.1.0 drops it.

A package's peers apply to every entry. pnpm links a resolved peer as a
dependency of the package. So `pnpm install --prod`, in an app that holds
svelte as a dev dependency, installs svelte for the server too. PHR's image
check PHR-DEPLOY-013 refused that tree. An app that ships a server tree
removes the link with one override in `pnpm-workspace.yaml`:

```yaml
overrides:
  '@tinyland/tsd>svelte': '-'
```

| Manifest of this package | Override | Production tree, svelte a dev dependency of the app |
| --- | --- | --- |
| `svelte` a peer | none | svelte and its dependencies |
| `svelte` an optional peer | none | the same |
| `svelte` an optional peer | `'-'` | the same: pnpm keeps an optional peer |
| `svelte` a peer | `'-'` | `@tinyland/tsd` alone |

pnpm 10.13.1 and 11.27.0 both gave these rows on 2026-12-01, in a scratch
app with one other dependency. That is why the peer is required and Kit is
not declared. With the override the Svelte entry still compiles in the app:
Vite resolves `svelte` to the app's copy, and pnpm's default hoisting does
the same for Node and for type checks.

## Catalogue

The source catalogue is English and declared `as const`. Its keys are the
only keys. Every other locale is a `Partial` of it and falls back to English
per key.

```ts
import { createCatalogue, LEWISTON_LOCALES } from '@tinyland/tsd';
import { en } from './messages/en.ts';
import { so } from './messages/so.ts';
import soDrafts from './drafts/so.json';

export const cat = createCatalogue({
	source: en,
	sourceLocale: 'en',
	locales: LEWISTON_LOCALES,
	messages: { so },
	drafts: { so: soDrafts },
	reviewed: { so: ['nav.home'] },
});

cat.translator('so').t('card.units', { count: 3 });
```

`t` is typed. An unknown key, a missing placeholder and a count that is not a
number fail the type check. A plural message is an object of CLDR forms that
`Intl.PluralRules` picks from on `count`. A fallback message takes the English
rule, since its words are English. In an RTL locale each interpolated value
is isolated with U+2068 and U+2069.

`parts(key, params)` returns text parts and `{ slot }` parts for the
placeholders left unfilled. A page renders a link in place of a slot, so each
language keeps its own word order.

## Locales

`LEWISTON_LOCALES` holds PHR's six languages and two pseudolocales.

| Code | Language | dir | Intl tag |
| --- | --- | --- | --- |
| `en` | English | ltr | `en-US` |
| `so` | Soomaali | ltr | `so` |
| `fr` | Français | ltr | `fr` |
| `pt` | Português | ltr | `pt-PT` |
| `ar` | العربية | rtl | `ar-u-nu-latn` |
| `es` | Español | ltr | `es-US` |
| `en-XA` | accented and 35 percent longer, for overflow | ltr | `en-US` |
| `ar-XB` | each word forced right to left | rtl | `ar-u-nu-latn` |

Arabic keeps Western digits so numbers match the ids printed beside them.
Portuguese uses `pt-PT`, whose plural rule gives 0 the plural form.

`fmt.date` writes a day from month names and patterns pinned in
`src/core/format.ts`. It does not read the runtime's date data. Chrome has
no Somali data, so a day read from its Intl turns English after the page
loads. `test/format.test.ts` holds each pinned form equal to Node's output.

## Review state

Each string in each locale has a state: `source`, `reviewed`, `draft` or
`fallback`. A catalogue text is a draft until its key is listed in
`reviewed`. Every `tsd draft` entry is a draft. A draft whose English source
has changed since it was written is stale: the English shows until it is
drafted again.

```svelte
{@const e = i18n.entry('hero.title')}
<h1 lang={e.lang}>{e.text}</h1>
{#if e.state === 'draft'}<small>{i18n.t('tsd.draftLabel')}</small>{/if}
```

Here `tsd.draftLabel` is a key the site defines, such as "machine draft,
review pending". `cat.coverage(locale)` counts the keys in each state.

## Choosing the locale

`cat.resolveLocale(signals)` reads the signals in the catalogue's `order`.
The default order is the URL prefix (`/so/about`), then `?lang=`, then the
`tsd_lang` cookie. An explicit `?lang=` wins over a remembered choice, as
PHR-I18N-002 has it. `'accept'` adds Accept-Language in q order. PHR passes
`order: ['query', 'cookie', 'accept']`. A pseudolocale is reachable only
through `?lang=`, and a cookie does not hide it.

## English-only pages

Some pages stay in English and are linked from every language: hash-locked
terms and people pages, say. The spec's `englishOnly` predicate names them.
It gets the path without its locale prefix, query or hash.

```ts
const cat = createCatalogue({
	...spec,
	englishOnly: (path) => path === '/terms' || path.startsWith('/people/'),
});
cat.localizePath('/terms', 'so'); // '/terms'
cat.entries(['/', '/terms']); // '/', '/so', ... '/es', '/terms'
```

`localizePath` gives every locale the English path, so `chooseLanguage` and
the switcher return there. `entries` lists that one path, so a prerender
writes no `/so/terms`. `switcherItems` links every language to the English
page and sets `englishOnly` on each item, even when the caller passes
`href`. `LocaleSwitcher` then drops `hreflang` and marks each link
`data-tsd-english-only`. `localeHandle` keeps `lang="en"` on such a page,
whatever the prefix, cookie or `?lang=` says.

| Helper | Does |
| --- | --- |
| `splitPath`, `localizePath` | strip or set a locale prefix. The source locale has none unless `prefixSource` is set. An English-only path keeps the source version |
| `isEnglishOnly(path)` | whether the spec's `englishOnly` keeps the path, with or without a prefix, in English |
| `entries(paths)` | every switcher locale's version of each path, for prerendering |
| `htmlAttrs`, `fillHtml` | `lang` and `dir` for the html element, or the `%lang%` and `%dir%` slots in `app.html` filled |
| `chooseLanguage`, `returnPath` | a switcher POST: the locale and a same-origin path to return to |

In SvelteKit 3:

```ts
// src/hooks.server.ts
export const handle: Handle = localeHandle(cat);
// src/params.ts
export const params = defineParams({ lang: localeMatcher(cat) });
// src/routes/[[lang=lang]]/+layout.ts
export const prerender = true;
export const entries = () => localeEntries(cat);
```

`localeHandle` sets `event.locals.locale` and fills `<html lang="%lang%"
dir="%dir%"`. During prerendering it reads the path only, because Kit forbids
`url.searchParams` there.

## Components

`Bdi` wraps a data value, such as an address or an account id, so its own
direction cannot reorder the sentence around it. Data values are never
translated.

`LocaleSwitcher` takes `items` from `switcherItems(cat, locale, { path, mark })`.
Each language shows in its own name and direction. A draft language carries
its mark, worded in that language. `mode="link"` links each language's
version of the page, for a prerendered site. `mode="form"` posts to `action`,
so it works without JavaScript. It ships no CSS. Style it through `class` and
the `data-tsd-*` attributes, and hide `[data-tsd-label]` visually.

## tsd draft

```sh
tsd draft --list                       # gaps per locale, writes nothing
tsd draft --check                      # the same, exit 1 while any gap remains
TSD_TRANSLATE_URL=https://.../v1/translate tsd draft --locale so,fr
tsd draft --provider file --file translations.json
```

The config is `tsd.config.ts`, `.mjs` or `.js`. Its default export names
`source`, `sourceLocale`, `locales`, `messages`, `reviewed`, an optional
`glossary` and the `drafts` folder. A gap is a key missing from a locale, or a
draft whose source changed. The command fills gaps and writes
`<drafts>/<locale>.json` (`tsd: "drafts/1"`). Each entry keeps its text, the
source it translates, the provider and the time, with `state: "draft"`.

A translation that is empty, or whose placeholders differ from its source, is
refused and reported, and the run exits 1. So is a key whose request failed:
an HTTP error, a bad reply or the 120 second limit for one text, polling
included. The other keys of that locale are still drafted and written. A
plural message is drafted for each of the target's CLDR categories from the
matching English form. English has only `one` and `other`, so the four other
Arabic forms all start from the English `other` text and carry the same
machine draft until a reviewer splits them. `--batch` sets the items per
provider call. translate-refine still sends one text per request.

| Provider | Reads |
| --- | --- |
| `translate-refine` (default) | the TIN-8889 lane 4 entry: `POST {source, target, text, glossary, wait_ms}`, then `GET <endpoint>/<request_id>` while pending. The URL comes from `--endpoint` or `TSD_TRANSLATE_URL`, a bearer from `TSD_TRANSLATE_BEARER` |
| `file` | `{ "<locale>": { "<key or key#form>": "text" } }` |

## Build and test

Bazel 9.2.0 with Bzlmod, rules_js and aspect_rules_ts. Every module comes from
the Bazel Central Registry.

```sh
just test               # ask GF for every row of .github/lanes.json
just test //:test       # ask for the targets a row names
```

`just test` runs `gf-test -rows-only` from GloriousFlywheel. It sends the
work tree and asks the GF cell for the rows. Nothing builds on this host.
GloriousFlywheel runs the same rows for every pushed head and every open
pull request, so whichever asks second gets the stored result. Each row
posts one check run from the `gf-xoxd-ai` App. There is no GitHub Actions
workflow. `just test-local` runs the same targets with `bazel --batch` on
this host. It is local and non-qualifying.
`docs/RELEASE.md` holds the steps that release a version.

Both consumers today, latranslate and xoxd.ai, take the package as a pnpm
git dependency pinned to a commit, as below. To move one, change the commit
in its `package.json` and run `pnpm install` to relock. xoxd.ai's
`scripts/check-bazel-npm-pin-parity.mjs` requires that specifier and forbids
Bazel from also linking tsd.

The package has two install paths, and both work today. A pnpm app pins a
commit of this repository, as the two consumers do. A Bazel module takes
tsd 1.1.0 from the xoxd-ai registry, listed there since registry commit
`56a4cc0`. Its `.bazelrc` puts that registry before the Bazel Central
Registry:

```starlark
bazel_dep(name = "tsd", version = "1.1.0")  # MODULE.bazel
```

```sh
common --registry=https://raw.githubusercontent.com/xoxd-ai/bazel-registry/56a4cc008848c09f585a5d228bfa7f0e60a47883
common --registry=https://bcr.bazel.build
```

A BUILD file then links the package with
`npm_link_package(name = "node_modules/@tinyland/tsd", src = "@tsd//:pkg")`.

A pnpm app takes the package as a git dependency pinned to a commit. The
repository is public, so `pnpm install --frozen-lockfile` fetches it with no
credential and runs no build:

```json
"dependencies": { "@tinyland/tsd": "github:xoxd-ai/tsd#<a full commit sha>" }
```

The built package is committed in `dist/`, so the dependency needs no Bazel.
`bazel test //:dist_test` fails while `dist/` differs from the build of
`src/`. `bazel run //:write_dist` rewrites it and clears every execute bit,
so run `chmod +x dist/cli/main.js` after it. Git keeps that bit, so
`./dist/cli/main.js` runs from a checkout. Bazel copies sources into its
sandbox with the bit set, so `dist_test` cannot check it.

`compat/phr/run.sh` runs PHR's own i18n tests with PHR's core files replaced
by the shims in `compat/phr/shims`, which re-export `@tinyland/tsd/core`.
Only `context.ts` imports the Svelte entry. It covers
`src/lib/i18n/i18n.test.ts` and `msg.test.ts` only. PHR parity beyond those
two files is unproven. These have not run against the package:
`src/lib/registration/i18n.test.ts`, `src/lib/report/i18n-coded.test.ts`,
`src/lib/ui/nav.test.ts`, the other suites that use the i18n layer, and the
PHR build. PHR's `LocaleSwitcher.svelte`, `Bdi.svelte`, `index.ts` and
`template-scan.ts` have no shim. A migration replaces them with the package's
components, or keeps them and checks them by hand.

One behaviour differs from PHR. A plural message that falls back to English
picks its form with the English rule. PHR used the target's rule, so for
Arabic with count 0 it showed `en.zero ?? en.other`. TSd shows the English
form for 0, `other`. No compat test catches this.
