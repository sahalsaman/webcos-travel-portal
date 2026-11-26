"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { ChevronDown, Menu, X, LogOut, ExternalLink, type LucideIcon, Stars } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { useBusinessBrand } from "@/components/business-brand";
import { NotificationMenu } from "@/components/site/notification-menu";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  accessKey?: string;
  exact?: boolean;
  children?: NavItem[];
}

export function DashboardShell({
  nav,
  user,
  children,
}: {
  nav: NavItem[];
  user: { name?: string | null; email?: string | null; image?: string | null };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(() => nav.find((item) => item.children?.length && (pathname === item.href || pathname.startsWith(`${item.href}/`)))?.href ?? null);
  const brand = useBusinessBrand();

  useEffect(() => {
    const activeGroup = nav.find((item) => item.children?.length && (pathname === item.href || pathname.startsWith(`${item.href}/`)));
    if (activeGroup) setExpandedGroup(activeGroup.href);
  }, [nav, pathname]);

  const isActive = (item: NavItem) =>
    pathname === item.href || (!item.exact && item.href !== nav[0]?.href && pathname.startsWith(item.href)) || Boolean(item.children?.some(isActive));

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <Link href="/" className="flex h-20 items-center px-5 font-bold text-lg">
          {brand.logoUrl ? <Image src={brand.logoUrl} alt={brand.name} width={192} height={56} unoptimized className="h-14 w-48 max-w-full object-contain object-left" /> : <span>{brand.name}</span>}
      </Link>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {nav.map((item) => (
          item.children?.length ? <NavigationGroup key={item.href} item={item} pathname={pathname} open={expandedGroup === item.href} onToggle={() => setExpandedGroup((current) => current === item.href ? null : item.href)} onNavigate={() => setOpen(false)} /> : <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors", isActive(item) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}><item.icon className="size-5" />{item.label}</Link>
        ))}
      </nav>
      <div className="border-t border-border p-3">
        <Link
          href={brand.siteUrl}
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <ExternalLink className="size-4" /> View site
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: "/" })}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <LogOut className="size-4" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-secondary/30">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:block">
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Phone drawer */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute left-0 top-0 h-full w-64 border-r border-border bg-card">
            {SidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-border bg-card/80 px-4 backdrop-blur sm:px-6">
        
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Menu"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
          <div className="ml-auto flex items-center gap-3">
            <Button
              asChild
              className="group relative h-10 overflow-hidden rounded-full border-0 bg-gradient-to-r from-sky-500 via-blue-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-[0_0_0_4px_rgba(96,165,250,0.16),0_8px_20px_rgba(79,70,229,0.28)] transition-all duration-300 hover:-translate-y-0.5 hover:from-sky-500 hover:via-blue-600 hover:to-fuchsia-600 hover:shadow-[0_0_0_5px_rgba(139,92,246,0.18),0_12px_24px_rgba(79,70,229,0.38)] focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2"
            >
              <Link href="/ai">
                <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(255,255,255,0.45),transparent_28%)]" />
                <Stars className="relative size-4 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110" />
                <span className="relative">AI Assistance</span>
              </Link>
            </Button>
            <NotificationMenu />
            <ThemeToggle />
            <div className="flex items-center gap-2">
              <Avatar src={user.image} name={user.name ?? "User"} size={34} />
              <div className="hidden sm:block">
                <p className="text-sm font-medium leading-tight">{user.name}</p>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

function NavigationGroup({ item, pathname, open, onToggle, onNavigate }: { item: NavItem; pathname: string; open: boolean; onToggle: () => void; onNavigate: () => void }) {
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);

  return <div className="space-y-1"><button type="button" onClick={onToggle} aria-expanded={open} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors", active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}><item.icon className="size-5" /><span className="flex-1">{item.label}</span><ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} /></button>{open ? <div className="ml-6 space-y-1 border-l border-primary/20 py-1 pl-4">{item.children?.map((child) => { const childActive = pathname === child.href || (!child.exact && pathname.startsWith(`${child.href}/`)); return <Link key={child.href} href={child.href} onClick={onNavigate} className={cn("block rounded-md px-3 py-2 text-sm transition-colors", childActive ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground")}>{child.label}</Link>; })}</div> : null}</div>;
}
