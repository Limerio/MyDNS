import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { MotionConfig, motion } from "motion/react";
import { cn } from "@/lib/utils";

const SLIDE = { duration: 0.25, ease: [0.77, 0, 0.175, 1] } as const;

const ActiveTab = React.createContext<{ value: string | undefined; pillId: string }>({
  value: undefined,
  pillId: "",
});

const Tabs = ({
  className,
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) => {
  const pillId = React.useId();
  const [selected, setSelected] = React.useState(defaultValue);
  const active = value ?? selected;

  return (
    <ActiveTab value={{ value: active, pillId }}>
      <MotionConfig reducedMotion="user" transition={SLIDE}>
        <TabsPrimitive.Root
          className={cn("flex flex-col gap-4", className)}
          value={active}
          onValueChange={(next) => {
            setSelected(next);
            onValueChange?.(next);
          }}
          {...props}
        />
      </MotionConfig>
    </ActiveTab>
  );
};

const TabsList = ({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) => {
  return (
    <TabsPrimitive.List
      className={cn(
        "isolate inline-flex h-9 items-center justify-center rounded-lg bg-muted/50 p-1 text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
};

const TabsTrigger = ({
  className,
  children,
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) => {
  const active = React.use(ActiveTab);

  return (
    <TabsPrimitive.Trigger
      className={cn(
        "relative inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background transition-colors duration-250 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-foreground",
        className,
      )}
      value={value}
      {...props}
    >
      {active.value === value && (
        <motion.span
          layoutId={active.pillId}
          layoutDependency={active.value}
          className="absolute inset-0 -z-10 bg-background shadow-sm"
          style={{ borderRadius: 8 }}
        />
      )}
      {children}
    </TabsPrimitive.Trigger>
  );
};

const TabsContent = ({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) => {
  return <TabsPrimitive.Content className={cn("flex-1 outline-none", className)} {...props} />;
};

export { Tabs, TabsList, TabsTrigger, TabsContent };
