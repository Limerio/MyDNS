import { createElement, lazy, useState, type ComponentType } from "react";
import { matchPath } from "react-router-dom";

/**
 * Like React.lazy, but code that has already been fetched renders at once. React.lazy always
 * suspends the first time, and React then keeps the fallback on screen for about 300 ms.
 */
function lazyNamed<K extends string, P extends object>(
  importModule: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) {
  let loaded: ComponentType<P> | undefined;
  const load = async () => {
    loaded = (await importModule())[name];
    return { default: loaded };
  };
  const Lazy = lazy(load) as unknown as ComponentType<P>;
  function Loadable(props: P) {
    const [Current] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return createElement(Current, props);
  }
  return Object.assign(Loadable, { load });
}

export const ActivityChart = lazyNamed(() => import("@/components/dashboard/ActivityChart"), "ActivityChart");
export const TrafficChart = lazyNamed(() => import("@/components/stats/TrafficChart"), "TrafficChart");

export const QueriesPage = lazyNamed(() => import("./QueriesPage"), "QueriesPage");
export const StatsPage = lazyNamed(() => import("./StatsPage"), "StatsPage");
export const BlocklistsPage = lazyNamed(() => import("./BlocklistsPage"), "BlocklistsPage");
export const RulesPage = lazyNamed(() => import("./RulesPage"), "RulesPage");
export const DevicesPage = lazyNamed(() => import("./DevicesPage"), "DevicesPage");
export const DeviceDetailPage = lazyNamed(() => import("./DeviceDetailPage"), "DeviceDetailPage");
export const SettingsPage = lazyNamed(() => import("./SettingsPage"), "SettingsPage");

interface PageCode {
  page?: { load: () => Promise<unknown> };
  chart?: { load: () => Promise<unknown> };
}

const pages = {
  "/": { chart: ActivityChart },
  "/requetes": { page: QueriesPage },
  "/statistiques": { page: StatsPage, chart: TrafficChart },
  "/listes": { page: BlocklistsPage },
  "/regles": { page: RulesPage },
  "/appareils": { page: DevicesPage },
  "/appareils/:id": { page: DeviceDetailPage },
  "/parametres": { page: SettingsPage },
} satisfies Record<string, PageCode>;

export type PagePath = keyof typeof pages;

/** Fetches the code of a page and resolves once the page itself, without its chart, can render. */
async function loadPage({ page, chart }: PageCode): Promise<void> {
  // A failed fetch is not reported here: rendering the page tries again and shows the error.
  void chart?.load().catch(() => {});
  await page?.load().catch(() => {});
}

export async function loadPageAt(pathname: string): Promise<void> {
  const path = (Object.keys(pages) as PagePath[]).find((pattern) => matchPath(pattern, pathname));
  if (path) await loadPage(pages[path]);
}

/** Props for a link: fetches the code of `path` as soon as the user points at, focuses or touches it. */
export function prefetchOnIntent(path: PagePath) {
  const prefetch = () => void loadPage(pages[path]);
  return { onMouseEnter: prefetch, onFocus: prefetch, onTouchStart: prefetch };
}
