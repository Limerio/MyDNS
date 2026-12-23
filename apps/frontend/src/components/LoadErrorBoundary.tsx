import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Keeps the rest of the interface usable when lazy code cannot be fetched, e.g. after an upgrade of the server. */
export class LoadErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground">Impossible d'afficher ce contenu.</p>
        <Button variant="outline" onClick={() => window.location.reload()}>Recharger la page</Button>
      </div>
    );
  }
}
