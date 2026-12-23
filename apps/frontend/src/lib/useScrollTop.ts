import { useLayoutEffect, type RefObject } from "react";

/** Scrolls back to the top once the rows for `key` are shown, not while the previous ones still are. */
export function useScrollTop(ref: RefObject<HTMLElement | null>, key: string, stale: boolean) {
  useLayoutEffect(() => {
    if (!stale) ref.current?.scrollTo(0, 0);
  }, [ref, key, stale]);
}
