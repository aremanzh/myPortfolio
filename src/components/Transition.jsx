import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { gsap, ScrollTrigger } from "../lib/gsap";
import { normalizePath, reducedMotion } from "../lib/env";
import { scrollToTarget } from "../lib/scroll";
import { localeOf, localize } from "../i18n";

// useLayoutEffect warns when the page is prerendered; it only matters in the browser.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const TransitionContext = createContext({ go: () => {} });

// Read by page intros so they start as the curtain lifts, not behind it.
let covering = false;
export const introDelay = () => (covering ? 0.45 : 0.05);

/**
 * A scroll moves the view, not the keyboard: put focus where the visitor has
 * just been taken, so Tab and a screen reader carry on from there. Targets
 * are `tabIndex={-1}` regions (the page's <main>, a section).
 */
function focusTarget(target) {
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
}

function splitTarget(to) {
  const [path, hash] = to.split("#");
  return { path: path || "/", hash: hash ? `#${hash}` : "" };
}

/**
 * Route changes go through a curtain: cover, swap the route underneath,
 * reveal. Back/forward and reduced-motion visitors skip the curtain and just
 * get the new page at the top.
 */
export function TransitionProvider({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const overlay = useRef(null);
  const label = useRef(null);
  const busy = useRef(false);
  const shown = useRef(`${location.pathname}${location.hash}`);

  const go = useCallback(
    (target, name = "", { locale } = {}) => {
      // Links are written without the language prefix; add the right one.
      // Pass `locale` to switch language, otherwise the current one is kept.
      const to = localize(target, locale || localeOf(location.pathname));
      const { path, hash } = splitTarget(to);

      if (normalizePath(path) === normalizePath(location.pathname)) {
        scrollToTarget(hash || 0);
        if (hash) focusTarget(document.querySelector(hash));
        return;
      }
      if (busy.current) return;

      if (reducedMotion) {
        navigate(to);
        return;
      }

      busy.current = true;
      label.current.textContent = name;
      gsap
        .timeline()
        .set(overlay.current, { display: "grid", yPercent: 100 })
        .fromTo(label.current, { yPercent: 60, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.6, ease: "power3.out" }, 0.2)
        .to(overlay.current, { yPercent: 0, duration: 0.7, ease: "power4.inOut" }, 0)
        .add(() => {
          covering = true;
          navigate(to);
        });
    },
    [location.pathname, navigate]
  );

  useBrowserLayoutEffect(() => {
    const target = location.hash && document.querySelector(location.hash);
    scrollToTarget(target || 0, { immediate: true });

    // A new page, not the first load: the link that was followed is gone, so
    // start the visitor at the new content instead of leaving focus nowhere.
    const here = `${location.pathname}${location.hash}`;
    if (shown.current !== here) focusTarget(target || document.getElementById("main"));
    shown.current = here;

    // Layout of the new page is in place; let ScrollTrigger measure it.
    const refresh = requestAnimationFrame(() => ScrollTrigger.refresh());

    if (covering) {
      gsap.to(overlay.current, {
        yPercent: -100,
        duration: 0.8,
        ease: "power4.inOut",
        delay: 0.15,
        onStart: () => {
          covering = false;
        },
        onComplete: () => {
          gsap.set(overlay.current, { display: "none" });
          busy.current = false;
        },
      });
    }

    return () => cancelAnimationFrame(refresh);
  }, [location.pathname, location.hash]);

  const value = useMemo(() => ({ go }), [go]);

  return (
    <TransitionContext.Provider value={value}>
      {children}
      <div ref={overlay} className="curtain" aria-hidden="true">
        <span ref={label} className="curtain__label serif" />
      </div>
    </TransitionContext.Provider>
  );
}

export const usePageTransition = () => useContext(TransitionContext);

/**
 * Drop-in for router <Link>. Modified clicks (new tab, etc.) keep their
 * native behaviour.
 */
export function TLink({ to, name, locale, onClick, children, ...rest }) {
  const { go } = usePageTransition();
  // The real href (for new tabs, crawlers and the prerendered HTML) carries
  // the language prefix too.
  const href = localize(to, locale || localeOf(useLocation().pathname));

  const handleClick = (event) => {
    if (onClick) onClick(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    go(to, name, { locale });
  };

  return (
    <Link to={href} onClick={handleClick} hrefLang={locale} {...rest}>
      {children}
    </Link>
  );
}
