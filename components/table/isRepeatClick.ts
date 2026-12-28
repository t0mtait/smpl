import type { MouseEvent } from "react";

/**
 * True for the second click of a double-click. Rows leave the list at once, so
 * that click would land on the next row.
 */
export const isRepeatClick = (e: MouseEvent) => e.detail > 1;
