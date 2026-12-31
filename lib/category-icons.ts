/** The ready-made category icons. No imports: the browser, the server and the tests all use it. */
export const ICON_PRESETS = [
  ["shirt", "Shirt"], ["shoe", "Shoe"], ["watch", "Watch"], ["gem", "Jewellery"], ["bag", "Bag"], ["glasses", "Glasses"],
  ["laptop", "Laptop"], ["phone", "Phone"], ["headphones", "Headphones"], ["camera", "Camera"], ["tv", "TV"], ["gamepad", "Games"],
  ["house", "House"], ["sofa", "Sofa"], ["bed", "Bed"], ["lamp", "Lamp"], ["plug", "Plug"], ["drop", "Bathroom"],
  ["pot", "Cooking"], ["cup", "Cup"], ["utensils", "Cutlery"], ["wrench", "Tools"], ["scissors", "Crafts"], ["brush", "Art"],
  ["book", "Books"], ["music", "Music"], ["bike", "Bike"], ["car", "Car"], ["dumbbell", "Fitness"], ["ball", "Sport"],
  ["tent", "Outdoors"], ["plane", "Travel"], ["leaf", "Garden"], ["paw", "Pets"], ["blocks", "Toys"], ["gift", "Gifts"],
  ["health", "Health"], ["briefcase", "Work"], ["key", "Keys"], ["box", "Box"],
] as const;

export type IconPreset = (typeof ICON_PRESETS)[number][0];

export const isIconPreset = (value: unknown): value is IconPreset => ICON_PRESETS.some(([key]) => key === value);

/** An icon for items without a photo. It has a preset or an uploaded image, never both. */
export interface CategoryIcon {
  category: string;
  /** "" for the category itself. */
  subcategory: string;
  preset: IconPreset | null;
  photoPath: string | null;
}

/** The icon for an item: its subcategory's, or else its category's. */
export function findCategoryIcon(icons: CategoryIcon[], category?: string | null, subcategory?: string | null): CategoryIcon | null {
  const cat = (category ?? "").trim().toLowerCase();
  const sub = (subcategory ?? "").trim().toLowerCase();
  const inCategory = icons.filter((icon) => icon.category === cat);
  return (
    (sub ? inCategory.find((icon) => icon.subcategory.toLowerCase() === sub) : undefined) ??
    inCategory.find((icon) => icon.subcategory === "") ??
    null
  );
}
