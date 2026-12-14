import { page } from '$app/state';

const key = 'immich-private-library';
export const privateSession = $state({
  active: false,
  library: typeof window !== 'undefined' && sessionStorage.getItem(key) === '1',
});

export function setPrivateLibrary(enabled: boolean) {
  if (enabled) {
    sessionStorage.setItem(key, '1');
  } else {
    sessionStorage.removeItem(key);
  }
  if (!enabled) privateSession.library = false;
}

export function libraryScope() {
  const active = privateSession.library && !page.params.key && !page.params.slug;
  return {
    key: active ? ['private'] : [],
    options: active ? { headers: { 'x-immich-include-locked': '1' } } : {},
  };
}
