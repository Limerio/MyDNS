import { createElement, lazy, useState, type ComponentType } from "react";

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

export const prefetchChart = (chart: { load: () => Promise<unknown> }): void => {
  void chart.load().catch(() => {});
};
