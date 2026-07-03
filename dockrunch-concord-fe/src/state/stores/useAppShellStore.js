import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

const ALLOWED_THEMES = ['light', 'dark', 'financial'];

const resolveUpdater = (updater, previousValue) => (
  typeof updater === 'function' ? updater(previousValue) : updater
);

export const useAppShellStore = create(
  persist(
    (set, get) => ({
      sideBarOpen: true,
      isChartsVisible: false,
      theme: 'light',

      setSideBarOpen: (value) => set((state) => ({
        sideBarOpen: Boolean(resolveUpdater(value, state.sideBarOpen))
      })),

      setIsChartsVisible: (value) => set((state) => ({
        isChartsVisible: Boolean(resolveUpdater(value, state.isChartsVisible))
      })),

      setTheme: (themeName) => {
        if (!ALLOWED_THEMES.includes(themeName)) return;
        set({ theme: themeName });
      },

      resetAppShell: () => set({
        sideBarOpen: true,
        isChartsVisible: false,
        theme: 'light',
      })
    }),
    {
      name: 'app-shell-store-v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        sideBarOpen: state.sideBarOpen,
        theme: state.theme,
      }),
    }
  )
);
