'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  GraduationCap,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { HeaderNotificationBell } from '@/components/notifications/header-notification-bell';
import { useAuthSession, useUIPreferences } from '@/components/providers/app-providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/tooltip';
import { STUDENT_NAV_ITEMS, type NavItemConfig } from '@/config/navigation';
import { cn } from '@/lib/utils';
import { NavIcon } from './nav-icon';
import { ThemeLanguageControls } from './theme-language-controls';

function getInitials(nameOrEmail?: string): string {
  if (!nameOrEmail) return 'LM';
  const parts = nameOrEmail.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return nameOrEmail.slice(0, 2).toUpperCase();
}

export function AppShell({
  mode: _mode = 'student',
  children,
}: {
  mode?: 'student' | 'admin';
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '/dashboard';
  const { language, sidebarCollapsed, toggleSidebar } = useUIPreferences();
  const { user, authLoading, signOut } = useAuthSession();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [filterQuery, setFilterQuery] = React.useState('');

  const items: readonly NavItemConfig[] = STUDENT_NAV_ITEMS;

  const filteredItems = React.useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.labelEn.toLowerCase().includes(q) ||
        item.labelBn.toLowerCase().includes(q) ||
        item.descriptionEn.toLowerCase().includes(q),
    );
  }, [items, filterQuery]);

  React.useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const renderNavLinks = (collapsed: boolean) => (
    <nav
      aria-label="Workspace navigation"
      className="flex-1 space-y-1 overflow-y-auto px-3 py-3"
    >
      {filteredItems.map((item) => {
        const isActive =
          pathname === item.href ||
          (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
        const label = language === 'bn' ? item.labelBn : item.labelEn;

        const linkNode = (
          <Link
            key={item.key}
            href={item.href}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs'
                : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]',
              collapsed && 'justify-center px-2',
            )}
          >
            <NavIcon name={item.icon} className="size-4 shrink-0" />
            {!collapsed ? (
              <>
                <span className="truncate">{label}</span>
                {item.badge ? (
                  <Badge
                    variant={isActive ? 'secondary' : 'accent'}
                    className="ml-auto px-1.5 py-0 text-[10px]"
                  >
                    {item.badge}
                  </Badge>
                ) : null}
              </>
            ) : null}
          </Link>
        );

        return collapsed ? (
          <Tooltip key={item.key} label={label} className="w-full">
            {linkNode}
          </Tooltip>
        ) : (
          linkNode
        );
      })}
    </nav>
  );

  const renderSidebarProfileFooter = (collapsed: boolean) => {
    if (authLoading) {
      return (
        <div className="shrink-0 border-t border-[var(--border)] p-3">
          <div className="h-10 animate-pulse rounded-lg bg-[var(--muted)]/60" />
        </div>
      );
    }

    if (!user) {
      return (
        <div className="shrink-0 border-t border-[var(--border)] p-3">
          <Link
            href="/login"
            className={cn(
              'flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/60 px-3 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]',
              collapsed && 'justify-center px-2',
            )}
          >
            <LogIn className="size-4 shrink-0 text-[var(--primary)]" />
            {!collapsed ? <span>{language === 'bn' ? 'সাইন ইন করুন' : 'Sign In'}</span> : null}
          </Link>
        </div>
      );
    }

    const displayName = user.fullName || user.email;
    const initials = getInitials(displayName);

    const triggerButton = (
      <button
        type="button"
        aria-label="Open profile menu"
        className={cn(
          'flex w-full items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/40 px-2.5 py-2 text-left transition-colors hover:bg-[var(--secondary)]',
          collapsed && 'justify-center px-2',
        )}
      >
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-[var(--primary-foreground)]">
          {initials}
        </div>
        {!collapsed ? (
          <>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                {displayName}
              </div>
              <div className="truncate text-[11px] text-[var(--muted-foreground)]">
                {user.email}
              </div>
            </div>
            <ChevronsUpDown className="size-4 shrink-0 text-[var(--muted-foreground)]" />
          </>
        ) : null}
      </button>
    );

    return (
      <div className="shrink-0 border-t border-[var(--border)] p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            {collapsed ? (
              <Tooltip label={displayName} className="w-full">
                {triggerButton}
              </Tooltip>
            ) : (
              triggerButton
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-60">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-0.5">
                <span className="truncate text-xs font-semibold">{displayName}</span>
                <span className="truncate text-[11px] text-[var(--muted-foreground)]">
                  {user.email}
                </span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings" className="flex cursor-pointer items-center gap-2">
                <Settings className="size-4" />
                <span>{language === 'bn' ? 'প্রোফাইল ও সেটিংস' : 'Profile & Preferences'}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings/education" className="flex cursor-pointer items-center gap-2">
                <BookOpen className="size-4" />
                <span>
                  {language === 'bn' ? 'শিক্ষা ব্যবস্থা ও লেবেল' : 'Education System & Labels'}
                </span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => void signOut()}
              className="cursor-pointer text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
            >
              <LogOut className="size-4" />
              <span>{language === 'bn' ? 'সাইন আউট' : 'Sign Out'}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[var(--background)] text-[var(--foreground)]">
      {/* Desktop Collapsible Sticky Sidebar */}
      <aside
        className={cn(
          'hidden border-r border-[var(--border)] bg-[var(--card)] transition-all duration-200 md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col md:overflow-hidden',
          sidebarCollapsed ? 'md:w-18' : 'md:w-68',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]">
              <GraduationCap className="size-5" />
            </div>
            {!sidebarCollapsed ? (
              <div className="flex flex-col">
                <span className="text-sm font-bold leading-none">LearnMate AI</span>
                <span className="mt-1 text-[11px] font-medium text-[var(--muted-foreground)]">
                  {language === 'bn' ? 'ব্যক্তিগত ওয়ার্কস্পেস' : 'Study Workspace'}
                </span>
              </div>
            ) : null}
          </Link>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:inline-flex"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="size-4" />
            ) : (
              <ChevronLeft className="size-4" />
            )}
          </Button>
        </div>

        {!sidebarCollapsed ? (
          <div className="shrink-0 px-3 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-[var(--muted-foreground)]" />
              <Input
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder={language === 'bn' ? 'মেনু খুঁজুন...' : 'Filter navigation...'}
                aria-label="Filter navigation links"
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        ) : null}

        {renderNavLinks(sidebarCollapsed)}
        {renderSidebarProfileFooter(sidebarCollapsed)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[var(--card)] shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-4">
              <Link href="/" className="flex items-center gap-2.5 font-bold">
                <div className="flex size-8 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
                  <GraduationCap className="size-4" />
                </div>
                <span className="text-sm">LearnMate AI</span>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <X className="size-4" />
              </Button>
            </div>
            {renderNavLinks(false)}
            {renderSidebarProfileFooter(false)}
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--border)] bg-[var(--card)]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden"
            >
              <Menu className="size-4" />
            </Button>

            <div className="flex items-center gap-2">
              <Badge variant="accent">
                {user?.targetExam ||
                  (language === 'bn' ? 'ব্যক্তিগত স্টাডি ওয়ার্কস্পেস' : 'Personal Study Workspace')}
              </Badge>
              <span className="hidden text-xs text-[var(--muted-foreground)] sm:inline">
                {language === 'bn'
                  ? 'ওপেনরাউটার এআই গেটওয়ে (openrouter/free)'
                  : 'OpenRouter AI Gateway (openrouter/free)'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <HeaderNotificationBell label={language === 'bn' ? 'বিজ্ঞপ্তি' : 'Notifications'} />
            ) : null}
            <ThemeLanguageControls />
            {!authLoading && !user ? (
              <Link href="/login" className="hidden sm:inline-flex">
                <Button variant="secondary" size="sm">
                  {language === 'bn' ? 'সাইন ইন' : 'Sign In'}
                </Button>
              </Link>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
