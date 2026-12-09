# AGENTS.md

## Coding Guidelines

- Prefer composability over inheritance.
- Prefer the functional paradigm over any other.
- Always use Effect instead of `try`/`catch` blocks. Model failures as tagged errors (`Schema.TaggedError`) and validate untrusted data with Effect `Schema`.
- Import Effect modules from their subpaths (`effect/Effect`, `effect/Schema`) instead of the `effect` barrel, which loads every module.
- Do not write unnecessary comments. Do not add a comment when the code is self-explanatory; only comment to explain non-obvious intent or rationale (the "why", not the "what"). This also applies to single-line TSDoc comments (e.g. `/** ... */`) that merely restate a self-explanatory name — those are useless, omit them.
- Always write TSDocs for public functions in a package, but only when they add real information (parameters, return semantics, examples, caveats); skip trivial restatements.
- Never abbreviate identifiers or names. Always prefer the full word: `configuration` over `config`, `application` over `app`, `directory` over `dir`, `repository` over `repo`, `properties` over `props`, and so on.
- Always write tests.
- Tests must mirror the folder structure of the main code. For example, `src/a/b.ts` has a test at `test/a/b.test.ts`, and `src/a/b/c/d/a.ts` becomes `test/a/b/c/d/a.test.ts`.
- Always add a changeset for user-facing changes.

## Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

## Tooling

- This repository uses [Vite+](https://viteplus.dev) (`vp`) as its unified toolchain for building (`vp pack`), testing (`vp test`), and running tasks (`vp run`). There is no more tsdown, turbo, or rstest.
- Build and test configuration lives in each package's `vite.config.ts` (`pack` and `test` blocks). Do not add `tsdown.config.ts`, `rstest.config.ts`, or `vitest.config.ts`.
- Tests use Vitest through Vite+. Import test helpers from `vite-plus/test` instead of `@rstest/core` or `vitest`.
- The environment (Node, pnpm) is provided by devenv, and `vp` comes from the workspace devDependency. Always run commands through devenv, e.g. `devenv shell -- pnpm run lint`, `devenv shell -- vp run -r build`, `devenv shell -- vp run -r test`.
- ESLint owns formatting through `eslint.config.mjs`. Use `devenv shell -- pnpm run lint:fix` to format and `devenv shell -- pnpm run lint` to validate. Do not use `vp fmt` or `vp check --fix`; their formatter does not follow this repository's ESLint stylistic rules.

## Publishing New Packages: Pre-trust Bootstrap

This repository uses Changesets and npm trusted publishing (OIDC) through `.github/workflows/release.yml`. Trust is configured per npm package, not per repository or scope. A new public package must exist on npm before its trusted publisher can be configured; CI cannot create it through OIDC alone.

Before merging a new package's version PR:

1. Confirm the package's exact name from its `package.json` and that it is intended to be public. Do not bootstrap private workspace packages.
2. Use npm 11.15.0 or later (`npm trust` requires it), log in locally with `devenv shell -- npm login`, and enable account-level 2FA.
3. Check whether the package already exists with `devenv shell -- npm view <package-name> version`. A 404 can also mean an authentication or permission problem; confirm the name and account before treating it as a new package.
4. For a missing package, publish a minimal placeholder from a temporary directory, then authorize this repository's release workflow:

```sh
package_name='@ceo.paludetto/pi-example'
placeholder_directory="$(mktemp -d)"

printf '{"name":"%s","version":"0.0.0-trust-setup","description":"Temporary trusted publishing bootstrap","files":["package.json"]}\n' \
  "$package_name" > "$placeholder_directory/package.json"

devenv shell -- npm publish "$placeholder_directory" \
  --access public \
  --tag temp \
  --provenance=false

devenv shell -- npm trust github "$package_name" \
  --repo ceopaludetto/pi \
  --file release.yml \
  --allow-publish
```

Replace `package_name` with the real package name. The placeholder is a public registry publication, not a dry run. It does not contain implementation code or change the repository's package version. The `temp` tag keeps the bootstrap release separate from the intended `latest` release; provenance is disabled only for this local placeholder.

5. Complete npm's browser/2FA approvals for publishing and trust configuration. Login alone may not authorize these operations. Use an interactive terminal; an agent needs explicit permission to publish and must wait for the maintainer's approval, never bypass 2FA.
6. For an existing package, skip the placeholder and inspect `devenv shell -- npm trust list "$package_name"`. Create trust only if absent; do not overwrite or revoke existing trust without checking its configuration and obtaining approval.
7. Merge the version PR, or rerun the failed release job if it already merged. CI publishes the real version through OIDC. Verify the workflow logs and `devenv shell -- npm view "$package_name" dist-tags --json --prefer-online`; `latest` should point to the real release. Registry visibility may lag behind a successful publish.

Keep `id-token: write` in the release workflow. The trusted publisher must match `ceopaludetto/pi` and the filename `release.yml` exactly (not the full workflow path). Keep each package's `repository.url` pointing to this repository. If the workflow is renamed, update package trust configurations as well.

An OIDC token-exchange failure followed by a publish 404 can indicate a missing package or missing/mismatched trust. Inspect the failing package name in the logs rather than assuming every package needs bootstrapping. Do not add a long-lived npm publishing token to work around this bootstrap requirement.

References: [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust), [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).
