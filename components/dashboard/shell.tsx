"use client";

import { useCallback, useEffect, useState } from "react";
import { Sidebar, MobileNav } from "./sidebar";
import { DashboardTopbar } from "./topbar";
import { ConnectProviderDialog } from "./connect-provider-dialog";
import { ProviderDialogProvider } from "./provider-dialog-context";
import { DashboardDataProvider } from "./dashboard-data-context";
import { CommandPalette } from "./command-palette";
import { BottomNav } from "./bottom-nav";
import { FeedbackDialog } from "./feedback-dialog";
import { PrivacyProvider } from "./privacy-mode";
import { useAutoSync } from "@/hooks/dashboard/useAutoSync";
import { cn } from "@/lib/utils";

interface DashboardShellProps {
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = "hashory:sidebar-open";

/**
 * Déclencheur de la mise à jour automatique. Sans rendu : il existe
 * uniquement pour être monté à l'intérieur du fournisseur de données.
 */
function AutoSync() {
  useAutoSync();
  return null;
}

export function DashboardShell({ children }: DashboardShellProps) {
  const [connectDialogOpen, setConnectDialogOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // L'état replié de la sidebar est une préférence : on la retient.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (stored !== null) setSidebarOpen(stored === "true");
    } catch {
      /* stockage indisponible (navigation privée) : on garde la valeur par défaut */
    }
  }, []);

  // Raccourci global d'ouverture de la palette de commandes.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((value) => {
      const next = !value;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  return (
    <ProviderDialogProvider
      value={{
        open: connectDialogOpen,
        setOpen: setConnectDialogOpen,
        openDialog: () => setConnectDialogOpen(true),
        closeDialog: () => setConnectDialogOpen(false),
      }}
    >
      <DashboardDataProvider>
        <PrivacyProvider>
          <AutoSync />
          <div className="flex h-dvh overflow-hidden bg-background">
            {/* Sidebar — dépliée ou réduite à un rail d'icônes. La bascule est
                instantanée : animer `width` recalculerait la mise en page de
                tout le tableau de bord à chaque image. */}
            <div
              className={cn(
                "hidden md:block shrink-0 overflow-hidden",
                sidebarOpen ? "w-[232px]" : "w-[72px]"
              )}
            >
              <Sidebar collapsed={!sidebarOpen} />
            </div>

            {/* Colonne principale — l'unique container scrollable */}
            {/* `overscroll-contain` : en bout de défilement, la page derrière
                ne bouge pas et le « tirer pour rafraîchir » ne se déclenche pas. */}
            <div className="flex flex-col flex-1 min-w-0 overflow-y-auto overscroll-contain scrollbar-subtle">
              <MobileNav onOpenFeedback={() => setFeedbackOpen(true)} />

              <div className="hidden md:block sticky top-0 z-30">
                <DashboardTopbar
                  onToggleSidebar={toggleSidebar}
                  onConnectProvider={() => setConnectDialogOpen(true)}
                  onOpenCommandPalette={() => setPaletteOpen(true)}
                  onOpenFeedback={() => setFeedbackOpen(true)}
                />
              </div>

              <main className="reveal-product flex-1">{children}</main>

              <BottomNav />
            </div>
          </div>

          <ConnectProviderDialog open={connectDialogOpen} onOpenChange={setConnectDialogOpen} />
          <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            onConnectProvider={() => setConnectDialogOpen(true)}
          />
        </PrivacyProvider>
      </DashboardDataProvider>
    </ProviderDialogProvider>
  );
}
