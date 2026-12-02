"use client";
import { useEffect } from "react";
/** Expand ancestor toggles before navigating to a heading, including deep links. */
export function NotionAnchors() {
  useEffect(() => {
    const reveal = (hash: string) => {
      let id: string; try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
      const target = document.getElementById(id); if (!target) return;
      let parent: HTMLElement | null = target;
      while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement; }
      target.scrollIntoView();
    };
    const hash = () => reveal(window.location.hash);
    const click = (event: MouseEvent) => { const anchor = (event.target as Element).closest?.('a[href^="#block-"]'); if (anchor) reveal(anchor.getAttribute("href") || ""); };
    hash(); document.addEventListener("click", click); window.addEventListener("hashchange", hash);
    return () => { document.removeEventListener("click", click); window.removeEventListener("hashchange", hash); };
  }, []);
  return null;
}
