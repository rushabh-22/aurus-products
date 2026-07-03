# State Management (Hybrid)

This app now follows a hybrid approach:

- Keep existing Context providers for current stable flows (`Auth`, `Theme`, `1003`, `Results`).
- Use Zustand for new product/module state to avoid provider bloat and reduce unnecessary re-renders.

## Stores

- `useAppShellStore`: cross-product shell state (`sideBarOpen`, `isChartsVisible`, `theme`).
- `useProductWorkspaceStore`: zoomed-out product workspace state (active product/module, filters, layout mode).

## Usage

```js
import { useProductWorkspaceStore } from '@/state';

const activeProduct = useProductWorkspaceStore((s) => s.activeProduct);
const setActiveProduct = useProductWorkspaceStore((s) => s.setActiveProduct);
```

## Migration Rule

For new screens/features:

1. Add a Zustand store slice under `src/state/stores`.
2. Keep API calls and UI behavior unchanged.
3. Move only local feature state first, then migrate context consumers gradually.
