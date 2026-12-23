import NumberFlow from "@number-flow/react";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLL_TIMING } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: number | undefined;
  failed: boolean;
  detail?: { value: number | undefined; prefix?: string; suffix?: string };
  icon: LucideIcon;
}

export const StatCard = ({ title, value, failed, detail, icon: Icon }: StatCardProps) => {
  const missing = value === undefined;

  return (
    <Card className="relative gap-3">
      <CardOverlay />
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="font-sans text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </CardHeader>
      <CardContent>
        <div className="relative font-heading text-3xl font-bold">
          <NumberFlow
            value={value ?? 0}
            locales="fr-FR"
            transformTiming={ROLL_TIMING}
            className={cn(missing && "invisible")}
          />
          {missing && (
            <div className="absolute inset-0 flex items-center">
              {failed ? (
                <span className="font-sans text-sm font-normal text-muted-foreground">
                  Indisponible
                </span>
              ) : (
                <Skeleton className="h-6 w-24" />
              )}
            </div>
          )}
        </div>
        {detail && (
          <p className={cn("mt-1 text-xs text-muted-foreground", missing && "invisible")}>
            <NumberFlow
              {...detail}
              value={detail.value ?? 0}
              locales="fr-FR"
              transformTiming={ROLL_TIMING}
            />
          </p>
        )}
      </CardContent>
    </Card>
  );
};
