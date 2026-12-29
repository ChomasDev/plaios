"use client";
import type { MicrofrontendProps } from "@plaios/microfrontend";
import { useEffect, useState } from "react";

import { findChapter, GUIDE, PARTS } from "../../src/guide/index.js";
import type { Chapter } from "../../src/guide/chapter.js";
import { ArchitectureMap } from "./diagram.js";
import { NODES } from "./diagram-model.js";
import { Markdown, openSection } from "./markdown.js";

export default function DeveloperGuide(_props: MicrofrontendProps) {
  const current = useCurrentChapter();

  return <div className="dg-page">
    <Hero />
    <section className="dg-map-section" aria-labelledby="dg-map-title">
      <h2 id="dg-map-title" tabIndex={-1} className="dg-section-title">The map</h2>
      <p className="dg-section-lede">
        Follow an owner turn from input to output. Hover or focus a box to see its connections.
        Select it to read the contract. Guest and local routes can skip steps.
      </p>
      <ArchitectureMap onOpen={(kind) => {
        const chapter = findChapter(kind);
        if (chapter) openSection(chapter.id);
      }} />
    </section>
    <div className="dg-layout">
      <Contents current={current} />
      <div className="dg-chapters">
        {GUIDE.map((chapter, index) => <ChapterView key={chapter.id} chapter={chapter} number={index + 1} />)}
      </div>
    </div>
  </div>;
}

function Hero() {
  return <header className="dg-hero">
    <p className="dg-eyebrow">PLAIOS · Developer guide</p>
    <h1>Build a PLAIOS plugin.<br /><span>Start with the contract.</span></h1>
    <p className="dg-lede">
      Trace a message, pick the right interface and check what the host supplies.
      The page and the read_developer_guide tool share all {GUIDE.length} chapters and {NODES.length} interface kinds.
    </p>
    <div className="dg-shortcuts">
      <button type="button" onClick={() => openSection("generator")}>Generator checklist</button>
      <button type="button" onClick={() => openSection("quickstart")}>First plugin</button>
      <button type="button" onClick={() => openSection("plugins")}>Plugin index</button>
    </div>
  </header>;
}

function Contents({ current }: { current?: string }) {
  return <nav className="dg-toc" aria-label="Chapters">
    <select id="dg-contents" aria-label="Jump to chapter" value={current ?? ""} onChange={(event) => openSection(event.target.value)}>
      <option value="" disabled>Jump to chapter</option>
      {PARTS.map((part) => <optgroup key={part} label={part}>
        {GUIDE.filter((chapter) => chapter.part === part).map(({ id, title }) =>
          <option key={id} value={id}>{title}</option>,
        )}
      </optgroup>)}
    </select>
    {PARTS.map((part) => <div key={part} className="dg-toc-part">
      <p>{part}</p>
      <ul>{GUIDE.filter((chapter) => chapter.part === part).map((chapter) => <li key={chapter.id}>
        <a
          href={`#${chapter.id}`}
          aria-current={current === chapter.id ? "location" : undefined}
          onClick={(event) => {
            event.preventDefault();
            openSection(chapter.id);
          }}
        >
          {chapter.title}
        </a>
      </li>)}</ul>
    </div>)}
  </nav>;
}

function ChapterView({ chapter, number }: { chapter: Chapter; number: number }) {
  return <article id={chapter.id} tabIndex={-1} className="dg-chapter" data-chapter={chapter.id}>
    <header>
      <span className="dg-number">{String(number).padStart(2, "0")}</span>
      <div>
        <h2 className="dg-chapter-title">{chapter.title}</h2>
        <p className="dg-tagline">{chapter.tagline}</p>
      </div>
    </header>
    <Markdown text={chapter.markdown} />
    <button className="dg-back" type="button" onClick={() => openSection("dg-contents")}>Back to chapters</button>
  </article>;
}

/** The chapter whose top most recently crossed the upper third of the screen. */
function useCurrentChapter(): string | undefined {
  const [current, setCurrent] = useState<string>();

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.find((entry) => entry.isIntersecting);
      if (visible) setCurrent(visible.target.id);
    }, { rootMargin: "-15% 0px -70% 0px" });

    for (const { id } of GUIDE) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }

    return () => observer.disconnect();
  }, []);

  return current;
}
