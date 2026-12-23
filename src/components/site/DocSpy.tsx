"use client";

import { useEffect } from "react";

/** 文档目录高亮：当前读到哪一节，左侧目录就亮哪一项。 */
export function DocSpy() {
  useEffect(() => {
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".doc-toc a[href^='#']"));
    const map = new Map(links.map((a) => [a.getAttribute("href")!.slice(1), a]));
    const sections = Array.from(map.keys()).map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    if (!sections.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (!vis) return;
        links.forEach((a) => a.classList.remove("on"));
        const a = map.get(vis.target.id);
        a?.classList.add("on");
        a?.scrollIntoView({ block: "nearest", inline: "nearest" });
      },
      { rootMargin: "-80px 0px -65% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);
  return null;
}
