import { useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

/** Takes the place of `src/lib/nav.ts` in the static build, on the browser's own history. */

const MOVED = "lingos:moved";
const subscribe = (f: () => void) => {
  window.addEventListener("popstate", f);
  window.addEventListener(MOVED, f);
  return () => {
    window.removeEventListener("popstate", f);
    window.removeEventListener(MOVED, f);
  };
};
function go(how: "pushState" | "replaceState", href: string) {
  const from = location.pathname;
  history[how](null, "", href);
  window.dispatchEvent(new Event(MOVED));
  if (how === "pushState" || location.pathname !== from) window.scrollTo(0, 0);
}
const router = {
  push: (href: string) => go("pushState", href),
  replace: (href: string) => go("replaceState", href),
  back: () => history.back(),
};
export const useRouter = () => router;

/** Some hosts add a slash or an ending to the address of a file. */
const path = () => location.pathname.replace(/(\/index)?\.html$|\/+$/, "") || "/";
export const usePathname = () => useSyncExternalStore(subscribe, path);
export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function Link({ href, replace, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; replace?: boolean }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    // A new tab or window is still the browser's own job.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    router[replace ? "replace" : "push"](href);
  };
  return <a {...rest} href={href} onClick={click} />;
}
