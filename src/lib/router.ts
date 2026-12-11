import { useEffect, useState } from 'react';

export const parse = () => (location.hash.replace(/^#/, '') || '/').split('?')[0];

export function navigate(path: string, replace = false) {
  if (replace) history.replaceState(null, '', '#' + path); else location.hash = path;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute() {
  const [path, setPath] = useState(parse());
  useEffect(() => {
    const on = () => { setPath(parse()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return path;
}
