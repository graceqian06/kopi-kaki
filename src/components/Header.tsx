import { Link } from "@tanstack/react-router";
import { Coffee } from "lucide-react";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-semibold text-primary">
          <Coffee className="h-5 w-5" />
          RC4 Coffee Academy
        </Link>
        <nav className="flex items-center gap-1 text-sm sm:gap-2">
          <NavLink to="/">Menu</NavLink>
          <NavLink to="/sessions">Sessions</NavLink>
          <NavLink to="/status">Status</NavLink>
          <Link to="/auth" className="ml-1 rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground/70 hover:text-foreground sm:px-4">
            Owner login
          </Link>
        </nav>
      </div>
    </header>
  );
}

function NavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: true }}
      activeProps={{ className: "bg-secondary text-secondary-foreground" }}
      className="rounded-full px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:px-4"
    >
      {children}
    </Link>
  );
}
