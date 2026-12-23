import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TimelinePoint } from "@mydns/shared";

export const ActivityChart = ({ timeline }: { timeline: TimelinePoint[] | undefined }) => {
  const chartData =
    timeline?.map((t) => ({
      hour: new Date(t.hour).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      total: t.total,
      blocked: t.blocked,
    })) ?? [];

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.72 0.1 78 / 0.15)" />
        <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip />
        <Area
          type="monotone"
          dataKey="total"
          stackId="1"
          stroke="oklch(0.58 0.2 27)"
          fill="oklch(0.58 0.2 27 / 0.3)"
          name="Total"
        />
        <Area
          type="monotone"
          dataKey="blocked"
          stackId="2"
          stroke="oklch(0.72 0.1 78)"
          fill="oklch(0.72 0.1 78 / 0.3)"
          name="Bloquées"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
};
