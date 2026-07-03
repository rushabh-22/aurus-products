import { create } from 'zustand';

/**
 * Shared shell for upcoming product screens.
 * Keep product-specific data in separate stores/slices as they are introduced.
 */
export const useProductWorkspaceStore = create((set) => ({
  activeProduct: null,
  activeModule: null,
  layoutMode: 'default',
  filters: {},

  setActiveProduct: (activeProduct) => set({ activeProduct }),
  setActiveModule: (activeModule) => set({ activeModule }),
  setLayoutMode: (layoutMode) => set({ layoutMode }),
  setFilters: (filters) => set({ filters: { ...filters } }),
  patchFilters: (partialFilters) => set((state) => ({
    filters: { ...state.filters, ...partialFilters }
  })),
  resetWorkspace: () => set({
    activeProduct: null,
    activeModule: null,
    layoutMode: 'default',
    filters: {},
  })
}));
