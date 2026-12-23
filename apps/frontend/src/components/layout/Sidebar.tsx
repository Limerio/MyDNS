import { useState } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import * as Dialog from "@radix-ui/react-dialog";
import {
  LayoutDashboard,
  List,
  BarChart3,
  Shield,
  Scale,
  Monitor,
  Settings,
  Flame,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const links: { to: LinkProps["to"]; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Tableau de bord", icon: LayoutDashboard },
  { to: "/requetes", label: "Requêtes DNS", icon: List },
  { to: "/statistiques", label: "Statistiques", icon: BarChart3 },
  { to: "/listes", label: "Listes de blocage", icon: Shield },
  { to: "/regles", label: "Règles", icon: Scale },
  { to: "/appareils", label: "Appareils", icon: Monitor },
  { to: "/parametres", label: "Paramètres", icon: Settings },
];

const NavTitle = () => {
  return (
    <span className="mb-4 flex shrink-0 items-center gap-2 px-3 py-2">
      <Flame className="size-5 text-primary" />
      <span className="font-heading text-sm font-bold text-sidebar-foreground">Navigation</span>
    </span>
  );
};

const NavLinks = ({ onNavigate }: { onNavigate?: () => void }) => {
  return (
    <nav className="flex flex-1 flex-col gap-1">
      {links.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: to === "/", includeSearch: false }}
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors"
          activeProps={{
            className:
              "bg-sidebar-accent text-sidebar-primary font-medium shadow-[0_0_16px_oklch(0.58_0.2_27/0.15)]",
          }}
          inactiveProps={{
            className:
              "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
          }}
        >
          <Icon className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
};

export const Sidebar = () => {
  return (
    <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-64 shrink-0 flex-col gap-1 self-stretch border-r border-sidebar-border bg-sidebar/80 p-4 backdrop-blur-md lg:flex">
      <NavTitle />
      <NavLinks />
    </aside>
  );
};

export const MobileNav = () => {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Ouvrir le menu">
          <Menu className="size-5" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 duration-300 ease-drawer data-[state=open]:animate-in data-[state=open]:fade-in data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:duration-200 lg:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col gap-1 overflow-y-auto border-r border-sidebar-border bg-sidebar p-4 duration-300 ease-drawer data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-200 motion-safe:data-[state=open]:slide-in-from-left motion-safe:data-[state=closed]:slide-out-to-left motion-reduce:data-[state=open]:fade-in motion-reduce:data-[state=closed]:fade-out lg:hidden"
        >
          <Dialog.Title>
            <NavTitle />
          </Dialog.Title>
          <NavLinks onNavigate={() => setOpen(false)} />
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-3 right-3"
              aria-label="Fermer le menu"
            >
              <X className="size-4" />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
