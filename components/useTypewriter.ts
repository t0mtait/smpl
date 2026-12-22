"use client";

import { useEffect, useState } from "react";

const TYPE_MS = 90;
const DELETE_MS = 45;
const HOLD_MS = 1600;
const GAP_MS = 400;
const MAX_LENGTH = 32;

/**
 * A placeholder that types one of the person's item names, deletes it, and
 * moves to the next. Shows `fallback` when there are no names, when `active`
 * is false, and for people who ask for less motion.
 */
export function useTypewriter(names: string[], fallback: string, active = true): string {
  const [text, setText] = useState<string | null>(null);
  // Compared by content, so a new array with the same names does not restart it.
  const key = JSON.stringify([...new Set(names.map((n) => n.trim().slice(0, MAX_LENGTH)).filter(Boolean))]);

  useEffect(() => {
    const list = JSON.parse(key) as string[];
    if (!active || list.length === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setText(null);
      return;
    }
    let index = Math.floor(Math.random() * list.length);
    let length = 0;
    let deleting = false;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      // By code point, so an emoji is never cut in half.
      const chars = Array.from(list[index]);
      length += deleting ? -1 : 1;
      setText(chars.slice(0, length).join(""));
      let wait = deleting ? DELETE_MS : TYPE_MS;
      if (!deleting && length >= chars.length) {
        deleting = true;
        wait = HOLD_MS;
      } else if (deleting && length <= 0) {
        deleting = false;
        index = (index + 1) % list.length;
        wait = GAP_MS;
      }
      timer = setTimeout(step, wait);
    };
    timer = setTimeout(step, GAP_MS);
    return () => clearTimeout(timer);
  }, [key, active]);

  return text ?? fallback;
}
