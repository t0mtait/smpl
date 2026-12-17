import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "smpl. — a 30-day wishlist and a calm inventory",
    short_name: "smpl.",
    description:
      "Stop impulse buying with a 30-day wishlist cooldown — and keep a calm, private home for everything you already own.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f3ee",
    theme_color: "#1c1917",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
    share_target: {
      action: "/wishlist",
      method: "GET",
      params: {
        title: "title",
        text: "text",
        url: "url",
      },
    },
  };
}
