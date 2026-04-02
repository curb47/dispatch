import { useState, useEffect, useCallback } from 'react';

function getHashPath(): string {
  const hash = window.location.hash;
  return hash.startsWith('#') ? hash.slice(1) : '/';
}

export function useHashRoute(): { path: string; navigate: (to: string) => void } {
  const [path, setPath] = useState(getHashPath);

  useEffect(() => {
    function onHashChange() {
      setPath(getHashPath());
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((to: string) => {
    window.location.hash = to;
  }, []);

  return { path, navigate };
}

type RouteMatch = { match: true; params: Record<string, string> } | { match: false };

export function matchRoute(path: string, pattern: string): RouteMatch {
  const pathParts = path.split('/').filter(Boolean);
  const patternParts = pattern.split('/').filter(Boolean);

  if (pathParts.length !== patternParts.length) return { match: false };

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const pat = patternParts[i];
    if (pat.startsWith(':')) {
      params[pat.slice(1)] = pathParts[i];
    } else if (pat !== pathParts[i]) {
      return { match: false };
    }
  }

  return { match: true, params };
}
