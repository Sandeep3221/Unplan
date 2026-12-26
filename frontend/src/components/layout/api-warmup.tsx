"use client";

import { useEffect } from "react";
import { apiBaseUrl } from "@/lib/api";

/** Wakes a sleeping API host while the visitor is still reading a public page. */
export function ApiWarmup() {
  useEffect(() => {
    void fetch(`${apiBaseUrl}/health`, { cache: "no-store", credentials: "omit" }).catch(() => {});
  }, []);
  return null;
}
