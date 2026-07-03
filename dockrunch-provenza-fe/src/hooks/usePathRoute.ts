import { useEffect, useState } from "react";

import { defaultRoute, routePaths } from "../config/provenza";
import type { RouteKey } from "../types";

type RouteResolution = {
  route: RouteKey;
  isRecognizedPath: boolean;
};

function routeFromPathname(pathname: string): RouteResolution {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const matchedRoute = (Object.entries(routePaths) as Array<[RouteKey, string]>).find(
    ([, path]) => path === normalizedPath,
  );

  if (matchedRoute) {
    return { route: matchedRoute[0], isRecognizedPath: true };
  }
  return { route: defaultRoute, isRecognizedPath: false };
}

export function usePathRoute() {
  const [{ route, isRecognizedPath }, setRouteState] = useState<RouteResolution>(() =>
    routeFromPathname(window.location.pathname),
  );

  useEffect(() => {
    const syncRoute = () => {
      const resolution = routeFromPathname(window.location.pathname);
      setRouteState(resolution);
    };
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, []);

  const setRoute = (nextRoute: RouteKey, replace = false) => {
    const nextPath = routePaths[nextRoute];
    if (window.location.pathname !== nextPath) {
      const historyMethod = replace ? "replaceState" : "pushState";
      window.history[historyMethod](null, "", nextPath);
    }
    setRouteState({ route: nextRoute, isRecognizedPath: true });
  };

  return [route, setRoute, isRecognizedPath] as const;
}
