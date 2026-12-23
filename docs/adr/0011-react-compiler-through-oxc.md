# React Compiler through its Rust port

React Compiler memoizes components at build time. We run it through `oxc-transform-react`, which keeps Babel out of the build, and accept that its support in `@vitejs/plugin-react` is experimental.

## Consequences

- Avoid components that read variables of an enclosing function. The compiler can move a `useState` initializer to module level, where those variables do not exist. Nothing reports it at build time, so run `pnpm test:e2e` after upgrading the compiler.
- `lazyNamed` opts out with `"use no memo"` for that reason. Without it, every lazy page fails to render.
- `QueriesPage` opts out too, and `react/incompatible-library` is off for it: the compiler cannot memoize a component that uses TanStack Virtual, and the query log must stay virtualized.
- Set `compiler: { logDiagnostics: true }` in `vite.config.ts` to list the components it skips.
