/** Инструменты отладки сцены: Vite в разработке или страница с `?debug`. */
export function devToolsEnabled(): boolean {
  const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
  if (env?.DEV) return true;
  return new URLSearchParams(location.search).has('debug');
}
