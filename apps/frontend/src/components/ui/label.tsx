import * as React from "react";
import { cn } from "@/lib/utils";

const Label = ({ className, htmlFor, ...props }: React.ComponentProps<"label">) => {
  return (
    <label
      htmlFor={htmlFor}
      className={cn("text-sm font-medium leading-none", className)}
      {...props}
    />
  );
};

export { Label };
