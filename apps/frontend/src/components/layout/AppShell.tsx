import { useEffect } from "react";
import { Outlet } from "@tanstack/react-router";
import { connectLiveWs } from "@/stores/live";
import { BackgroundLayers, Header } from "./Header";
import { ErrorNotice } from "./ErrorNotice";
import { Sidebar } from "./Sidebar";

export const AppShell = () => {
  useEffect(() => connectLiveWs(), []);

  return (
    <div className="relative isolate flex min-h-screen w-full flex-col">
      <BackgroundLayers />
      <Header />
      <div className="flex w-full flex-1">
        <Sidebar />
        <main className="w-full min-w-0 flex-1 px-4 py-6 lg:px-12 xl:px-16">
          <ErrorNotice />
          <Outlet />
        </main>
      </div>
    </div>
  );
};
