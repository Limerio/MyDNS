import type { ReactNode } from "react";

export const ErrorText = ({ children }: { children: ReactNode }) => (
  <span className="block text-sm text-destructive transition-[opacity,translate] duration-160 ease-out starting:opacity-0 motion-safe:starting:-translate-y-1">
    {children}
  </span>
);
