# `lazyNamed` instead of `React.lazy`

`React.lazy` suspends on first render even when the code is already there, and React then keeps the fallback on screen for about 300 ms. Pages and charts use `lazyNamed` from `src/pages/lazy.ts`, which renders code that has already been fetched at once.

## Consequences

- Links fetch the code of their page on hover, focus or touch, so most navigations show no fallback.
- A failed prefetch is not reported. Rendering the page tries again, and `LoadErrorBoundary` shows the error, for example after a server upgrade.
