import type { CSSProperties } from "react";

interface SnowLayer {
  /** Size of the repeating tile, in px. The layer falls by `height`. */
  width: number;
  height: number;
  /** Seconds to fall one tile, and to sway one way. */
  fall: number;
  sway: number;
  /** x, y, radius, opacity */
  flakes: [number, number, number, number][];
}

const LAYERS: SnowLayer[] = [
  {
    width: 420,
    height: 320,
    fall: 27,
    sway: 11,
    flakes: [
      [58, 42, 1, 0.2],
      [232, 188, 1.3, 0.28],
      [361, 97, 1.1, 0.24],
    ],
  },
  {
    width: 560,
    height: 384,
    fall: 20,
    sway: 13,
    flakes: [
      [77, 301, 1.6, 0.3],
      [190, 66, 1.9, 0.24],
      [318, 226, 1.5, 0.36],
      [431, 121, 2, 0.28],
      [512, 344, 1.7, 0.32],
    ],
  },
  {
    width: 700,
    height: 448,
    fall: 17,
    sway: 9,
    flakes: [
      [49, 130, 2.2, 0.3],
      [151, 379, 2.6, 0.36],
      [262, 38, 2.3, 0.42],
      [367, 268, 2.8, 0.28],
      [455, 412, 2.1, 0.44],
      [571, 177, 2.5, 0.34],
      [655, 316, 2.4, 0.4],
    ],
  },
];

/**
 * Faint drifting snow behind the app. It never takes a click, takes its colour
 * from the theme, and is hidden from people who ask for reduced motion. The
 * layers are moved by the browser's compositor, so no script runs for it.
 */
export function Snowfall() {
  return (
    <div aria-hidden="true" data-snow className="pointer-events-none fixed inset-0 -z-10 overflow-hidden text-muted motion-reduce:hidden">
      {LAYERS.map((layer, i) => (
        // Phones get two layers: fewer flakes and less memory.
        <div
          key={i}
          className={i === 2 ? "snow-sway hidden sm:block" : "snow-sway"}
          style={{ "--snow-sway": `${layer.sway}s` } as CSSProperties}
        >
          <div
            className="snow-fall"
            style={{ "--snow-fall": `${layer.fall}s`, "--snow-tile": `${layer.height}px` } as CSSProperties}
          >
            <svg width="100%" height="100%">
              <defs>
                <pattern id={`snow-${i}`} width={layer.width} height={layer.height} patternUnits="userSpaceOnUse">
                  {layer.flakes.map(([x, y, r, opacity]) => (
                    <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="currentColor" fillOpacity={opacity} />
                  ))}
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill={`url(#snow-${i})`} />
            </svg>
          </div>
        </div>
      ))}
    </div>
  );
}
