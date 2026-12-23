import type { QueryAction } from "@mydns/shared";
import { keepPreviousData, mutationOptions, queryOptions } from "@tanstack/react-query";
import { api } from "./http";

interface QueryLogFilters {
  domain: string;
  action: QueryAction | "";
}

const QUERY_LOG_KEY = ["query-log"];

const given = ({ domain, action }: QueryLogFilters) => ({
  domain: domain || undefined,
  action: action || undefined,
});

export const queryLogQuery = ({ page, ...filters }: QueryLogFilters & { page: number }) =>
  queryOptions({
    queryKey: [...QUERY_LOG_KEY, { page, ...filters }],
    queryFn: ({ signal }) =>
      api.GET("/api/v1/queries", {
        signal,
        params: { query: { ...given(filters), page, limit: 50 } },
      }),
    refetchInterval: 10000,
    placeholderData: keepPreviousData,
  });

export const purgeQueryLogMutation = mutationOptions({
  mutationFn: () => api.DELETE("/api/v1/queries"),
  onSuccess: (_data, _variables, _onMutateResult, { client }) => {
    void client.invalidateQueries({ queryKey: QUERY_LOG_KEY });
  },
});

export const exportQueryLogMutation = mutationOptions({
  mutationFn: async (filters: QueryLogFilters) => {
    const csv = await api.GET("/api/v1/queries/export", {
      params: { query: given(filters) },
      parseAs: "blob",
    });
    const url = URL.createObjectURL(csv);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mydns-queries.csv";
    a.click();
    URL.revokeObjectURL(url);
  },
});
