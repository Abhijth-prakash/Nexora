# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Frontend tests

Run these commands from this app's directory.

```sh
npm test
npm run test:watch
npm run test:ci
npm run test:coverage
npm run typecheck:test
```

Jest uses jsdom and a test-only Babel config for TypeScript, JSX, and a fixed
`import.meta.env` fixture. Each test gets a fresh Redux store and memory router
through `src/tests/render.tsx`. Use the Axios adapter in `src/tests/mocks/api.ts`
to supply endpoint responses. Unmatched requests fail the test and never reach
a backend. Keep test fixtures inside this app and use dummy data.

Put tests under `src/tests`. The app TypeScript configuration excludes these
files, and `tsconfig.test.json` checks them separately. Coverage is reported in
the terminal and written to `coverage/lcov-report/index.html`.
