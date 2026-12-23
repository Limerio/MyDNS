import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { LoadErrorBoundary } from "@/components/LoadErrorBoundary";
import { BackgroundLayers, Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function AppShell() {
  const { pathname } = useLocation();

  return (
    <div className="relative isolate flex min-h-screen w-full flex-col">
      <BackgroundLayers />
      <Header />
      <div className="flex w-full flex-1">
        <Sidebar />
        {/* min-w-0: without it the column is as wide as the data it holds. */}
        <main className="w-full min-w-0 flex-1 px-4 py-6 lg:px-12 xl:px-16">
          <Suspense fallback={<p className="text-muted-foreground">Chargement…</p>}>
            <LoadErrorBoundary key={pathname}>
              <Outlet />
            </LoadErrorBoundary>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
