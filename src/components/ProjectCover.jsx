import React from "react";
import PodType from "./PodType";

/**
 * A project's cover. Uses the screenshot when there is one. Otherwise the
 * project's mark is set in pods, so work without public screenshots still
 * gets a designed cover and never a placeholder image.
 *
 * `live` turns the generated cover into the interactive simulation; keep it
 * for the one large cover on a case page.
 *
 * `eager` is for a cover that is on screen when the page opens. `priority`
 * is the browser's fetch priority: "high" for the one image that is the
 * largest thing in the first view, "low" for one that sits in the viewport
 * but starts hidden (lazy loading cannot defer those). Leave both off for
 * everything further down the page.
 */
export default function ProjectCover({ project, sizes = "100vw", eager = false, priority, live = false }) {
  const { cover, mark, type, stack, tone } = project;

  if (cover) {
    return (
      <div className="cover">
        <img
          src={cover.sm}
          srcSet={cover.srcSet}
          sizes={sizes}
          alt={cover.alt}
          width={cover.width}
          height={cover.height}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={priority}
          decoding="async"
        />
      </div>
    );
  }

  return (
    <div className={`cover cover--${tone}`}>
      <PodType text={mark} tone={tone} live={live} />
      <div className="cover__meta t-mono" aria-hidden="true">
        <span>{type}</span>
        <span>{stack.slice(0, 3).join(" / ")}</span>
      </div>
    </div>
  );
}
