import { createElement, lazy, useState, type ComponentType } from "react";
import { matchPath } from "react-router-dom";

const lazyNamed = <K extends string, P extends object>(
  importModule: () => Promise<Record<K, ComponentType<P>>>,
  name: K,
) => {
  let loaded: ComponentType<P> | undefined;
  const load = async () => {
    loaded = (await importModule())[name];
    return { default: loaded };
  };
  const Lazy = lazy(load) as unknown as ComponentType<P>;
  const Loadable = (props: P) => {
    "use no memo";

    const [Current] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return createElement(Current, props);
  };
  return Object.assign(Loadable, { load });
};

export const ActivityChart = lazyNamed(
  () => import("@/components/dashboard/ActivityChart"),
  "ActivityChart",
);
export const TrafficChart = lazyNamed(
  () => import("@/components/stats/TrafficChart"),
  "TrafficChart",
);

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

const loadPage = async ({ page, chart }: PageCode): Promise<void> => {
  void chart?.load().catch(() => {});
  await page?.load().catch(() => {});
};

export const loadPageAt = async (pathname: string): Promise<void> => {
  const path = (Object.keys(pages) as PagePath[]).find((pattern) => matchPath(pattern, pathname));
  if (path) await loadPage(pages[path]);
};

export const prefetchOnIntent = (path: PagePath) => {
  const prefetch = () => void loadPage(pages[path]);
  return { onMouseEnter: prefetch, onFocus: prefetch, onTouchStart: prefetch };
};
