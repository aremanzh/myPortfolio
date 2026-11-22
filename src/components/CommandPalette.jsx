import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { scrollToTarget } from "../lib/scroll";
import { normalizePath, reducedMotion, setReducedMotion } from "../lib/env";
import { useContent } from "../data/site";
import { useProjects } from "../data/projects";
import { stripLocale, useLocale, useT } from "../i18n";
import { toggleSound, useSoundState } from "../lib/sound";
import { usePageTransition } from "./Transition";

export const OPEN_PALETTE = "palette:open";
export const RUN_CHAOS = "pods:chaos";

const isTyping = (el) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

// `closedby="any"` (click outside to close) is not in every browser yet.
const nativeLightDismiss = () => "closedBy" in HTMLDialogElement.prototype;

/**
 * Keyboard launcher: Cmd/Ctrl+K or "/" opens it, type to filter, arrows and
 * Enter to run. Everything in it is reachable elsewhere on the site; this is
 * the fast path.
 *
 * It is a native modal <dialog>: the browser makes the page behind it inert,
 * keeps focus inside, closes it on Esc and hands focus back to whatever
 * opened it. None of that is rebuilt here.
 */
export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const dialog = useRef(null);
  const list = useRef(null);
  const t = useT();
  const locale = useLocale();
  const sound = useSoundState();
  const { site } = useContent();
  const { projects } = useProjects();
  const { go } = usePageTransition();
  const { pathname: rawPath, hash } = useLocation();
  const pathname = stripLocale(normalizePath(rawPath));

  const commands = useMemo(() => {
    const nav = [
      { label: t("nav.home"), to: "/" },
      { label: t("nav.work"), to: "/works" },
      { label: t("nav.about"), to: "/#about" },
      { label: t("nav.contact"), to: "/contact" },
    ].map((item) => ({
      id: `go:${item.to}`,
      group: t("palette.goTo"),
      label: item.label,
      run: () => go(item.to, item.label),
    }));

    const work = projects.map((project) => ({
      id: `project:${project.slug}`,
      group: t("palette.project"),
      label: project.title,
      keywords: `${project.type} ${project.stack.join(" ")}`,
      run: () => go(`/works/${project.slug}`, project.title),
    }));

    const actions = [
      pathname === "/" && {
          id: "chaos",
          group: t("palette.action"),
          label: t("hero.chaos"),
          keywords: "kill pods cluster break",
          run: () => {
            scrollToTarget(0);
            window.dispatchEvent(new Event(RUN_CHAOS));
          },
        },
      {
        id: "language",
        group: t("palette.action"),
        label: t("palette.language"),
        keywords: "english malay bahasa melayu bm en language",
        run: () => go(`${pathname}${hash}`, locale === "ms" ? "EN" : "BM", { locale: locale === "ms" ? "en" : "ms" }),
      },
      {
        id: "sound",
        group: t("palette.action"),
        label: { off: t("sound.turnOn"), on: t("sound.turnOff"), waiting: t("sound.start") }[sound],
        keywords: "sound audio bunyi mute",
        run: toggleSound,
      },
      {
        id: "motion",
        group: t("palette.action"),
        label: reducedMotion ? t("motion.restore") : t("motion.reduce"),
        keywords: "motion animation reduce gerakan animasi kurang",
        run: () => setReducedMotion(!reducedMotion),
      },
      {
        id: "copy-email",
        group: t("palette.action"),
        label: t("palette.copyEmail"),
        keywords: site.email,
        run: () => navigator.clipboard && navigator.clipboard.writeText(site.email).catch(() => {}),
      },
      {
        id: "top",
        group: t("palette.action"),
        label: t("palette.top"),
        run: () => scrollToTarget(0),
      },
      ...site.socials.map((social) => ({
        id: `open:${social.label}`,
        group: t("palette.open"),
        label: social.label,
        run: () => window.open(social.href, "_blank", "noopener,noreferrer"),
      })),
    ].filter(Boolean);

    return [...nav, ...work, ...actions];
  }, [go, pathname, hash, locale, sound, site, projects, t]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    const score = (command) => {
      const label = command.label.toLowerCase();
      if (label.startsWith(q)) return 0;
      if (label.includes(q)) return 1;
      if (`${command.group} ${command.keywords || ""}`.toLowerCase().includes(q)) return 2;
      return -1;
    };
    return commands
      .map((command) => ({ command, rank: score(command) }))
      .filter((entry) => entry.rank >= 0)
      .sort((a, b) => a.rank - b.rank)
      .map((entry) => entry.command);
  }, [commands, query]);

  // Global shortcuts.
  useEffect(() => {
    const onKey = (event) => {
      const combo = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const slash = event.key === "/" && !isTyping(event.target);
      if (combo || slash) {
        event.preventDefault();
        setOpen((value) => (combo ? !value : true));
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE, onOpen);
    };
  }, []);

  // Keep the element in step with the state. showModal() moves focus to the
  // search field (the first control inside); close() hands it back.
  useEffect(() => {
    const el = dialog.current;
    if (open && !el.open) {
      setQuery("");
      setActive(0);
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Click outside to close, where the browser does not do it natively. Both
  // the press and the release must land outside the panel, so dragging a text
  // selection out of the field does not dismiss it.
  useEffect(() => {
    const el = dialog.current;
    if (nativeLightDismiss()) return undefined;
    const outside = (event) => {
      const r = el.getBoundingClientRect();
      return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (event) => {
      pressedOutside = outside(event);
    };
    const onUp = (event) => {
      if (pressedOutside && outside(event)) el.close();
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
    };
  }, []);

  useEffect(() => setActive(0), [query]);

  // Keep the highlighted row in view while arrowing through a long list.
  useEffect(() => {
    if (!open || !list.current) return;
    const row = list.current.children[active];
    if (row) row.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const close = () => dialog.current.close();

  const run = (command) => {
    close();
    // Let the close (and focus restore) settle before navigating.
    requestAnimationFrame(() => command.run());
  };

  // Esc is the dialog's own; Tab moves between the field and the close button.
  const onKeyDown = (event) => {
    // Enter while an IME is composing confirms the composition, not a command.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      run(results[active]);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label={t("palette.label")}
      // Esc and click-outside both close it (the effect above covers browsers
      // without `closedby`).
      closedby="any"
      onClose={() => setOpen(false)}
      // Wheel and touch over the panel or its backdrop stay out of the smooth
      // scroll, so the page behind does not move.
      data-lenis-prevent
    >
      {/* Nothing inside until it opens: no hidden list to keep up to date. */}
      {open && (
        <>
          <label className="palette__input t-mono">
            <span aria-hidden="true" className="accent">
              $
            </span>
            <span className="sr-only">{t("palette.search")}</span>
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t("palette.placeholder")}
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-list"
              aria-activedescendant={results[active] ? `palette-${results[active].id}` : undefined}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              enterKeyHint="go"
            />
          </label>

          <ul
            ref={list}
            id="palette-list"
            role="listbox"
            aria-label={t("palette.label")}
            className="palette__list"
            hidden={results.length === 0}
          >
            {results.map((command, i) => (
              <li
                key={command.id}
                id={`palette-${command.id}`}
                role="option"
                aria-selected={i === active}
                className={`palette__item ${i === active ? "is-active" : ""}`}
                onMouseMove={() => setActive(i)}
                onClick={() => run(command)}
              >
                <span>{command.label}</span>
                <span className="t-mono palette__group">{command.group}</span>
              </li>
            ))}
          </ul>
          {/* Outside the listbox, which may only hold options. Announced when
              a search comes up empty. */}
          <p role="status" className="palette__empty t-mono">
            {results.length === 0 ? t("palette.empty", { q: query }) : ""}
          </p>

          <div className="palette__hint t-mono">
            <span aria-hidden="true">{t("palette.move")}</span>
            <span aria-hidden="true">{t("palette.run")}</span>
            {/* A real control, so there is a way out without a keyboard. */}
            <button type="button" className="palette__close" onClick={close}>
              {t("palette.close")}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
