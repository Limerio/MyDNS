import NumberFlow from "@number-flow/react";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { ROLL_TIMING } from "@/lib/motion";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: number;
  detail?: { value: number; prefix?: string; suffix?: string };
  icon: LucideIcon;
}

export const StatCard = ({ title, value, detail, icon: Icon }: StatCardProps) => {
  return (
    <Card className="relative">
      <CardOverlay />
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className="size-4 text-primary" />
      </CardHeader>
      <CardContent>
        <div className="font-heading text-3xl font-bold">
          <NumberFlow value={value} locales="fr-FR" transformTiming={ROLL_TIMING} />
        </div>
        {detail && (
          <p className="mt-1 text-xs text-muted-foreground">
            <NumberFlow {...detail} locales="fr-FR" transformTiming={ROLL_TIMING} />
          </p>
        )}
      </CardContent>
    </Card>
  );
};
