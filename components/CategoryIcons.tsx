"use client";

import { createContext, useContext, useMemo, useState, type ReactNode, type SVGProps } from "react";
import { ItemPhoto } from "@/components/ui";
import { findCategoryIcon, type CategoryIcon, type IconPreset } from "@/lib/category-icons";
import { listPhotoSrc } from "@/lib/photo-names";

/** One path per ready-made icon, on a 24 × 24 grid. */
const PATHS: Record<IconPreset, string> = {
  shirt: "M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0Z",
  shoe: "M3 7v10h18v-2c0-2-1.5-3-4-3.5S12 9 11 6L8 8C6 9 4 8.5 3 7ZM3 14h18M12.5 9.5 11 11M15 11l-1.5 1.5",
  watch: "M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM12 9v3l2 1M9 6.5 9.5 2h5l.5 4.5M9 17.5l.5 4.5h5l.5-4.5",
  gem: "M6 4h12l4 6-10 11L2 10ZM2 10h20M9 10l3 11 3-11M9 10l3-6 3 6",
  bag: "M5 8h14l1 13H4ZM8.5 11V7a3.5 3.5 0 0 1 7 0v4",
  glasses: "M6 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM18 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM10 14.5a2 2 0 0 1 4 0M2 15l2-9h2M22 15l-2-9h-2",
  laptop: "M5 5h14v11H5ZM2 19h20",
  phone: "M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM11 18.5h2",
  headphones: "M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H5a1 1 0 0 1-1-1ZM20 14h-3v6h2a1 1 0 0 0 1-1Z",
  camera: "M3 8a2 2 0 0 1 2-2h2.5L9 4h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z",
  tv: "M3 7h18v12H3ZM8 3l4 4 4-4M8 22h8",
  gamepad: "M7 7h10a5 5 0 0 1 5 5.5c-.5 6-3 7-5.5 3.5h-9C5 19.5 2.5 18.5 2 12.5A5 5 0 0 1 7 7ZM8 10v4M6 12h4M15 13h.01M17.5 11h.01",
  house: "M3 11 12 3l9 8M5 9.5V21h14V9.5M10 21v-6h4v6",
  sofa: "M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M2 12.5a1.5 1.5 0 0 1 3 0V15h14v-2.5a1.5 1.5 0 0 1 3 0V19H2ZM5 19v2M19 19v2",
  bed: "M3 5v15M3 17h18M21 20v-6a3 3 0 0 0-3-3H3M7 11V8h5v3",
  lamp: "M8 3h8l3 9H5ZM12 12v9M8 21h8",
  plug: "M9 2v5M15 2v5M6 7h12v4a6 6 0 0 1-12 0ZM12 17v5",
  drop: "M12 3c4 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 2-6.5 6-11ZM9 14.5a3 3 0 0 0 3 3",
  pot: "M4 10h16v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3ZM1.5 12H4M20 12h2.5M3 10c0-2 4-3 9-3s9 1 9 3M12 7V4.5",
  cup: "M5 8h12v8a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 2v3M13 2v3",
  utensils: "M5 2v6a3 3 0 0 0 6 0V2M8 2v20M18 14V2c-3 1-4 5-4 9v3h4ZM18 14v8",
  wrench: "M14.5 6.5a5 5 0 0 1 6-3.5l-3 3 .5 2.5 2.5.5 3-3a5 5 0 0 1-6.5 6L8 21a2.5 2.5 0 0 1-4-4l9-9Z",
  scissors: "M6 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM6 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM8 7.5 21 18M8 16.5 21 6",
  brush: "M20 3c-4 1-9 5.5-11 9l3 3c3.5-2 7-7 8-12ZM9 12.5c-3 0-4 2-4 4.5 0 1.5-1 2.5-2.5 3 4 1.5 8.5.5 9-4.5",
  book: "M12 6C10 4.5 7 4 3 4v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2ZM12 6v14",
  music: "M9 18V5l11-2v13M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM17 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  bike: "M5.5 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM18.5 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM5.5 17 9 9h6.5l3 8M9 9l3.5 8 3-8M7.5 6H10M15.5 9l-1-4H17",
  car: "M3 17v-4l2-1 2-5h10l2 5 2 1v4ZM5 12h14M6.5 17v2.5M17.5 17v2.5M6.5 14.5h.01M17.5 14.5h.01",
  dumbbell: "M7 6v12M17 6v12M4 9v6M20 9v6M7 12h10M2 12h2M20 12h2",
  ball: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3v18M6 5.5c3.5 3.5 3.5 9.5 0 13M18 5.5c-3.5 3.5-3.5 9.5 0 13",
  tent: "M12 4 2 20h20ZM12 11l-5 9M12 11l5 9M12 4l1.5-2.5M12 4l-1.5-2.5",
  plane: "M12 2c-1 0-1.5 1-1.5 2.5V9L2 14v2l8.5-2.5V18L8 20v1.5l4-1 4 1V20l-2.5-2v-4.5L22 16v-2l-8.5-5V4.5C13.5 3 13 2 12 2Z",
  leaf: "M20 3C10 3 4 7 4 13.5 4 17 6.5 19 10 19c7 0 10-6 10-16ZM3 22c2-6 6-10 11-12.5",
  paw: "M12 12c-2.5 0-5.5 3-5.5 5.5 0 2.7 3 2 5.5 2s5.5.7 5.5-2C17.5 15 14.5 12 12 12ZM4.5 9a1.5 2 0 1 0 0 4 1.5 2 0 0 0 0-4ZM9 4a1.5 2 0 1 0 0 4 1.5 2 0 0 0 0-4ZM15 4a1.5 2 0 1 0 0 4 1.5 2 0 0 0 0-4ZM19.5 9a1.5 2 0 1 0 0 4 1.5 2 0 0 0 0-4Z",
  blocks: "M8.5 3h7v7h-7ZM4 13h7v7H4ZM13 13h7v7h-7Z",
  gift: "M3 8h18v4H3ZM5 12h14v9H5ZM12 8v13M12 8C9 8 6.5 7 6.5 5S10 2 12 8c2-6 5.5-5 5.5-3S15 8 12 8Z",
  health: "M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z",
  briefcase: "M3 8h18v12H3ZM8.5 8V4h7v4M3 13h18M12 12v2",
  key: "M7.5 11a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM11 12.5 20 3.5M16 7.5l3 3M18.5 5l2 2",
  box: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5ZM3 7.5l9 4.5 9-4.5M12 12v9",
};

export function PresetIcon({ preset, ...props }: { preset: IconPreset } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-preset={preset}
      {...props}
    >
      <path d={PATHS[preset]} />
    </svg>
  );
}

const IconsContext = createContext<{ icons: CategoryIcon[]; setIcons: (icons: CategoryIcon[]) => void }>({
  icons: [],
  setIcons: () => {},
});

/** The account's category icons, for every list. A new server render replaces them. */
export function CategoryIconsProvider({ initial, children }: { initial: CategoryIcon[]; children: ReactNode }) {
  const [icons, setIcons] = useState(initial);
  const [from, setFrom] = useState(initial);
  if (from !== initial) {
    setFrom(initial);
    setIcons(initial);
  }
  const value = useMemo(() => ({ icons, setIcons }), [icons]);
  return <IconsContext.Provider value={value}>{children}</IconsContext.Provider>;
}

export const useCategoryIcons = () => useContext(IconsContext);

/** One icon, filling its box. */
export function CategoryIconImage({ icon, size }: { icon: CategoryIcon; size: number }) {
  if (icon.photoPath) {
    return <ItemPhoto src={listPhotoSrc(icon.photoPath)} alt="" size={size} className="!object-contain p-[8%]" />;
  }
  return icon.preset ? (
    <div className="photo-empty">
      <PresetIcon preset={icon.preset} />
    </div>
  ) : null;
}

/** An item's photo in a list. Without one: its category's icon, or the empty camera. */
export function ListPhoto({
  photoPath,
  category,
  subcategory,
  size,
}: {
  photoPath?: string | null;
  category?: string | null;
  subcategory?: string | null;
  size: number;
}) {
  const { icons } = useCategoryIcons();
  const icon = photoPath ? null : findCategoryIcon(icons, category, subcategory);
  return icon ? <CategoryIconImage icon={icon} size={size} /> : <ItemPhoto src={listPhotoSrc(photoPath)} alt="" size={size} />;
}
