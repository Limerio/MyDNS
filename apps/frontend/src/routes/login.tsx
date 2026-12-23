import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Flame, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardOverlay } from "@/components/ui/card";
import { BackgroundLayers } from "@/components/layout/Header";
import { loginMutation } from "@/api/auth";
import { ActivityChart, prefetchChart } from "@/lib/charts";

const prefetchDashboard = () => prefetchChart(ActivityChart);

const LoginPage = () => {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation(loginMutation);

  const handleSubmit = (e: React.SubmitEvent) => {
    e.preventDefault();
    login.mutate({ username, password }, { onSuccess: () => void navigate({ to: "/" }) });
  };

  return (
    <div className="relative isolate flex min-h-screen w-full items-center justify-center px-4">
      <BackgroundLayers />
      <Card className="relative w-full max-w-md">
        <CardOverlay />
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex items-center gap-2">
            <Flame className="size-8 text-primary" />
            <Sparkles className="size-5 text-accent" />
          </div>
          <CardTitle className="text-2xl">MyDNS</CardTitle>
          <p className="text-sm text-muted-foreground">Filtrage DNS pour homelab</p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Identifiant</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <p role="alert" className="min-h-5 text-sm text-destructive">
                {login.error?.message}
              </p>
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={login.isPending}
              onMouseEnter={prefetchDashboard}
              onFocus={prefetchDashboard}
              onTouchStart={prefetchDashboard}
            >
              {login.isPending ? "Connexion…" : "Se connecter"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export const Route = createFileRoute("/login")({
  codeSplitGroupings: [],
  component: LoginPage,
});
