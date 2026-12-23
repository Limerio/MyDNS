import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AppShell } from "@/components/layout/AppShell";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import {
  BlocklistsPage,
  DeviceDetailPage,
  DevicesPage,
  QueriesPage,
  RulesPage,
  SettingsPage,
  StatsPage,
} from "@/pages/lazy";
import { getToken } from "@/lib/api";
import { connectLiveWs } from "@/stores/live";
import { useNoticeStore } from "@/stores/notice";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30000 } },
  mutationCache: new MutationCache({
    onMutate: () => useNoticeStore.getState().clear(),
    onError: (error) => useNoticeStore.getState().showError(error.message),
  }),
});

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  if (!getToken()) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const LiveWsProvider = ({ children }: { children: React.ReactNode }) => {
  useEffect(() => {
    if (!getToken()) return;
    return connectLiveWs();
  }, []);
  return <>{children}</>;
};

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <LiveWsProvider>
                    <AppShell />
                  </LiveWsProvider>
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="requetes" element={<QueriesPage />} />
              <Route path="statistiques" element={<StatsPage />} />
              <Route path="listes" element={<BlocklistsPage />} />
              <Route path="regles" element={<RulesPage />} />
              <Route path="appareils" element={<DevicesPage />} />
              <Route path="appareils/:id" element={<DeviceDetailPage />} />
              <Route path="parametres" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;
