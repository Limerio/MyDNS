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

const NavLinks = ({ onNavigate }: { onNavigate?: () => void }) => {
  return (
    <nav className="flex flex-1 flex-col gap-1">
      {links.map(({ to, label, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact: to === "/", includeSearch: false }}
          onClick={onNavigate}
          className="flex items-center gap-3 focus-ring min-h-10 rounded-md px-3 py-2 text-sm font-semibold transition-colors pointer-coarse:min-h-11"
          activeProps={{
            className: "bg-muted text-bright",
          }}
          inactiveProps={{
            className: "text-foreground/80 hover:bg-muted/50 hover:text-foreground",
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
    <aside className="sticky top-22 ml-4 hidden w-60 shrink-0 self-start rounded-lg border bg-card/90 p-3 shadow-(--shadow-card) lg:block xl:ml-16">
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
          <Menu />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 duration-300 ease-drawer data-[state=open]:animate-in data-[state=open]:fade-in data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:duration-200 lg:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-4 left-4 z-50 flex w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto rounded-lg border bg-popover p-4 duration-300 ease-drawer data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-200 motion-safe:data-[state=open]:slide-in-from-left motion-safe:data-[state=closed]:slide-out-to-left motion-reduce:data-[state=open]:fade-in motion-reduce:data-[state=closed]:fade-out lg:hidden"
        >
          <Dialog.Title className="px-3 text-xl font-bold">Navigation</Dialog.Title>
          <NavLinks onNavigate={() => setOpen(false)} />
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-3.5 right-4"
              aria-label="Fermer le menu"
            >
              <X />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
