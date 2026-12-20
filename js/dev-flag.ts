/** Инструменты отладки сцены: Vite в разработке или страница с `?debug`. */
export function devToolsEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  return new URLSearchParams(location.search).has('debug');
}
