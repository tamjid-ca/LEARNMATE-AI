'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { Toaster } from '@/components/ui/sonner';
import { notify } from '@/lib/ui/toast';
import type { SupportedLanguage } from '@/types/domain';

export interface AuthUserSummary {
  id: string;
  fullName: string;
  email: string;
  role: 'student' | 'content_manager' | 'admin';
  preferredLanguage?: SupportedLanguage;
  onboardingCompleted?: boolean;
  educationLevel?: string;
  targetExam?: string;
}

interface AuthSessionContextValue {
  user: AuthUserSummary | null;
  authLoading: boolean;
  refreshSession: () => Promise<AuthUserSummary | null>;
  setSessionUser: (user: AuthUserSummary | null) => void;
  signOut: () => Promise<void>;
}

const AuthSessionContext = React.createContext<AuthSessionContextValue | undefined>(undefined);

interface UIPreferencesContextValue {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  toggleLanguage: () => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
}

const UIPreferencesContext = React.createContext<UIPreferencesContextValue | undefined>(undefined);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [language, setLanguageState] = React.useState<SupportedLanguage>('en');
  const [sidebarCollapsed, setSidebarCollapsedState] = React.useState(false);
  const [user, setUser] = React.useState<AuthUserSummary | null>(null);
  const [authLoading, setAuthLoading] = React.useState(true);

  const refreshSession = React.useCallback(async (): Promise<AuthUserSummary | null> => {
    try {
      const res = await fetch('/api/v1/auth/me', { credentials: 'include' });
      if (!res.ok) {
        setUser(null);
        return null;
      }
      const json = (await res.json()) as {
        success?: boolean;
        data?: { user?: AuthUserSummary };
      };
      if (json.success && json.data?.user) {
        setUser(json.data.user);
        return json.data.user;
      }
      setUser(null);
      return null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signOut = React.useCallback(async () => {
    try {
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Proceed cleanly to local session clear and redirect
    }
    setUser(null);
    notify.success('Signed out cleanly.');
    router.push('/login');
    router.refresh();
  }, [router]);

  React.useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem('learnmate-lang');
      if (savedLang === 'en' || savedLang === 'bn') {
        setLanguageState(savedLang);
      }
      const savedSidebar = window.localStorage.getItem('learnmate-sidebar-collapsed');
      if (savedSidebar === 'true') {
        setSidebarCollapsedState(true);
      }
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }, []);

  const setLanguage = React.useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem('learnmate-lang', lang);
      document.documentElement.lang = lang;
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleLanguage = React.useCallback(() => {
    setLanguage(language === 'en' ? 'bn' : 'en');
  }, [language, setLanguage]);

  const setSidebarCollapsed = React.useCallback((collapsed: boolean) => {
    setSidebarCollapsedState(collapsed);
    try {
      window.localStorage.setItem('learnmate-sidebar-collapsed', String(collapsed));
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleSidebar = React.useCallback(() => {
    setSidebarCollapsed(!sidebarCollapsed);
  }, [sidebarCollapsed, setSidebarCollapsed]);

  const value = React.useMemo(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      sidebarCollapsed,
      setSidebarCollapsed,
      toggleSidebar,
    }),
    [language, setLanguage, toggleLanguage, sidebarCollapsed, setSidebarCollapsed, toggleSidebar],
  );

  const authValue = React.useMemo(
    () => ({
      user,
      authLoading,
      refreshSession,
      setSessionUser: setUser,
      signOut,
    }),
    [user, authLoading, refreshSession, signOut],
  );

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <AuthSessionContext.Provider value={authValue}>
        <UIPreferencesContext.Provider value={value}>
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </UIPreferencesContext.Provider>
      </AuthSessionContext.Provider>
    </NextThemesProvider>
  );
}

export function useUIPreferences(): UIPreferencesContextValue {
  const ctx = React.useContext(UIPreferencesContext);
  if (!ctx) {
    throw new Error('useUIPreferences must be used within AppProviders');
  }
  return ctx;
}

export function useAuthSession(): AuthSessionContextValue {
  const ctx = React.useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error('useAuthSession must be used within AppProviders');
  }
  return ctx;
}
