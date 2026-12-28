"use client";

import { useEffect, useRef } from "react";

/**
 * A caret that glides instead of jumping, for every text field in the app.
 *
 * Browsers cannot animate their own caret, so this hides it and draws one.
 * The native caret is kept wherever we could not place ours correctly: email
 * and number fields (no selection API), passwords (masked glyph widths are
 * the browser's own), touch screens, and for people who ask for less motion.
 */

type Field = HTMLInputElement | HTMLTextAreaElement;

const INPUT_TYPES = new Set(["text", "search", "url", "tel"]);

const COPIED = [
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontVariantNumeric", "fontFeatureSettings",
  "letterSpacing", "wordSpacing", "textTransform", "textIndent", "lineHeight",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
] as const;

function asField(el: Element | null): Field | null {
  if (el instanceof HTMLTextAreaElement) return el.readOnly ? null : el;
  if (el instanceof HTMLInputElement) return !el.readOnly && INPUT_TYPES.has(el.type) ? el : null;
  return null;
}

/** Viewport position of the caret, or null when it is scrolled out of sight. */
function measure(field: Field, mirror: HTMLDivElement, caretAt: number) {
  const style = getComputedStyle(field);
  const rect = field.getBoundingClientRect();
  for (const key of COPIED) mirror.style[key] = style[key];
  const px = (v: string) => parseFloat(v) || 0;
  const fontSize = px(style.fontSize);
  const height = Math.round(fontSize * 1.25);
  const multiline = field instanceof HTMLTextAreaElement;
  mirror.style.whiteSpace = multiline ? "pre-wrap" : "pre";
  mirror.style.overflowWrap = multiline ? "break-word" : "normal";
  mirror.style.width = multiline ? `${field.clientWidth}px` : "max-content";

  const marker = document.createElement("span");
  marker.textContent = "\u200b";
  mirror.replaceChildren(document.createTextNode(field.value.slice(0, caretAt)), marker);

  const innerLeft = rect.left + px(style.borderLeftWidth);
  const innerTop = rect.top + px(style.borderTopWidth);
  let x: number;
  let y: number;
  if (multiline) {
    x = innerLeft + marker.offsetLeft;
    y = innerTop + marker.offsetTop + (marker.offsetHeight - height) / 2 - field.scrollTop;
    if (y < innerTop - 2 || y + height > innerTop + field.clientHeight + 2) return null;
  } else {
    let offset = marker.offsetLeft;
    // Right and centred fields start their text away from the left padding.
    if (style.textAlign === "right" || style.textAlign === "end" || style.textAlign === "center") {
      mirror.textContent = field.value;
      const free = field.clientWidth - mirror.offsetWidth;
      if (free > 0) offset += style.textAlign === "center" ? free / 2 : free;
    }
    x = innerLeft + offset - field.scrollLeft;
    y = rect.top + (rect.height - height) / 2;
    if (x < innerLeft - 1 || x > innerLeft + field.clientWidth + 1) return null;
  }
  return { x, y, height, color: style.color };
}

export function SmoothCaret() {
  const caretRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const caret = caretRef.current;
    const mirror = mirrorRef.current;
    if (!caret || !mirror) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;

    let field: Field | null = null;
    let lastSignature = "";
    let lastBox = "";
    let frame = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;

    const release = () => {
      if (field) field.style.caretColor = "";
      field = null;
      lastSignature = "";
      lastBox = "";
      caret.style.opacity = "0";
    };

    // Polled once a frame while a field has focus: that also follows scrolling,
    // animations, controlled value changes and fields removed while focused.
    // It stops otherwise, so an idle page asks for no frames.
    const tick = () => {
      frame = 0;
      const next = asField(document.activeElement);
      if (next !== field) {
        release();
        field = next;
        if (field) field.style.caretColor = "transparent";
      }
      if (!field) return;
      frame = requestAnimationFrame(tick);

      const { selectionStart, selectionEnd, selectionDirection } = field;
      const rect = field.getBoundingClientRect();
      const box = `${rect.left},${rect.top},${rect.width},${rect.height},${field.scrollTop}`;
      const signature = `${box},${selectionStart},${selectionEnd},${field.scrollLeft},${field.value}`;
      if (signature === lastSignature) return;
      const moved = box !== lastBox;
      lastSignature = signature;
      lastBox = box;

      const at = selectionDirection === "backward" ? selectionStart : selectionEnd;
      const spot = at === null || selectionStart !== selectionEnd ? null : measure(field, mirror, at);
      if (!spot) {
        caret.style.opacity = "0";
        return;
      }
      // Glide only when the caret moves inside a field that stayed put.
      caret.style.transition = moved ? "none" : "transform 110ms cubic-bezier(0.2, 0.7, 0.3, 1)";
      caret.style.transform = `translate3d(${spot.x}px, ${spot.y}px, 0)`;
      caret.style.height = `${spot.height}px`;
      caret.style.backgroundColor = spot.color;
      caret.style.opacity = "1";
      // Solid while typing, blinking once it rests.
      caret.classList.remove("smooth-caret-blink");
      clearTimeout(idle);
      idle = setTimeout(() => caret.classList.add("smooth-caret-blink"), 500);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    document.addEventListener("focusin", wake);
    wake();

    return () => {
      document.removeEventListener("focusin", wake);
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      release();
    };
  }, []);

  return (
    <>
      <div ref={caretRef} aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[100] w-[1.5px] rounded-full opacity-0" />
      <div ref={mirrorRef} aria-hidden="true" className="pointer-events-none invisible fixed left-0 top-0 -z-10" />
    </>
  );
}
