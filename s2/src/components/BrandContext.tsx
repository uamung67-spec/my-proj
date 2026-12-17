"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";

export interface BrandConfig {
  brandName: string;
  brandTagline: string;
  logoUrl: string;
  logoGlyph: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  subDomain: string;
  subPageTitle: string;
  subWelcomeText: string;
  remarkPrefix: string;
  supportTelegram: string;
}

export interface AuthUser {
  userId: number;
  email: string;
  username: string;
  displayName: string;
  role: "super_admin" | "reseller";
  resellerId: number | null;
  totpEnabled: boolean;
  mustChangePassword: boolean;
}

interface BrandContextValue {
  brand: BrandConfig;
  setBrand: (b: BrandConfig) => void;
  refreshBrand: () => Promise<void>;
  user: AuthUser | null;
  authLoading: boolean;
  refreshAuth: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

const BrandContext = createContext<BrandContextValue | null>(null);

export function BrandProvider({ initialBrand, children }: { initialBrand: BrandConfig; children: ReactNode }) {
  const [brand, setBrandState] = useState(initialBrand);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const applyCssVars = useCallback((b: BrandConfig) => {
    if (typeof document === "undefined") return;
    document.documentElement.style.setProperty("--brand-primary", b.primaryColor);
    document.documentElement.style.setProperty("--brand-secondary", b.secondaryColor);
    document.documentElement.style.setProperty("--brand-accent", b.accentColor);
  }, []);

  useEffect(() => { applyCssVars(brand); }, [brand, applyCssVars]);
  const setBrand = useCallback((next: BrandConfig) => { setBrandState(next); applyCssVars(next); }, [applyCssVars]);

  const refreshBrand = useCallback(async () => {
    try {
      const res = await fetch("/api/branding", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.branding) setBrand(data.branding);
      }
    } catch { /* ignore */ }
  }, [setBrand]);

  const refreshAuth = useCallback(async (): Promise<AuthUser | null> => {
    setAuthLoading(true);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
        setAuthLoading(false);
        return data.user ?? null;
      }
    } catch { /* ignore */ }
    setUser(null);
    setAuthLoading(false);
    return null;
  }, []);

  useEffect(() => { void refreshAuth(); }, [refreshAuth]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    window.location.assign("/login");
  }, []);

  return <BrandContext.Provider value={{ brand, setBrand, refreshBrand, user, authLoading, refreshAuth, logout }}>{children}</BrandContext.Provider>;
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  if (!ctx) throw new Error("useBrand must be used inside BrandProvider");
  return ctx;
}
