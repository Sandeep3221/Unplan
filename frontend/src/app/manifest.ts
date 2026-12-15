import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Unplan",
    short_name: "Unplan",
    description: "Discover local experiences and make real-world plans across North Bengal.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf9f7",
    theme_color: "#c83b26",
    icons: [
      { src: "/icons/unplan-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/unplan-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/unplan-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
