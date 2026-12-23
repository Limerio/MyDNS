import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TimelinePoint } from "@mydns/shared";

interface TrafficChartProps {
  timeline: TimelinePoint[] | undefined;
  period: "24h" | "7d";
}

export const TrafficChart = ({ timeline, period }: TrafficChartProps) => {
  const chartData =
    timeline?.map((t) => ({
      label: new Date(t.hour).toLocaleString(
        "fr-FR",
        period === "7d"
          ? { day: "2-digit", hour: "2-digit" }
          : { hour: "2-digit", minute: "2-digit" },
      ),
      total: t.total,
      blocked: t.blocked,
    })) ?? [];

  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={chartData}>
        <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.72 0.1 78 / 0.15)" />
        <XAxis dataKey="label" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 11 }} />
        <Tooltip />
        <Bar dataKey="total" fill="oklch(0.58 0.2 27 / 0.7)" name="Total" radius={[4, 4, 0, 0]} />
        <Bar
          dataKey="blocked"
          fill="oklch(0.72 0.1 78 / 0.7)"
          name="Bloquées"
          radius={[4, 4, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
};
