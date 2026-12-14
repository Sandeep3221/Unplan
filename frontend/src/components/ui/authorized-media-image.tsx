"use client";

import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { fetchAuthorizedApiBlobUrl } from "@/services/experiences";

export function AuthorizedMediaImage({
  apiPath,
  alt,
  className = "object-cover",
  sizes,
  priority = false,
  fallback = null,
}: {
  apiPath: string | null | undefined;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  fallback?: ReactNode;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!apiPath) return;
    let active = true;
    let createdUrl: string | null = null;
    fetchAuthorizedApiBlobUrl(apiPath)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        // Fallback rendered cleanly
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [apiPath]);

  if (blobUrl) {
    return (
      <Image
        unoptimized
        src={blobUrl}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className={className}
      />
    );
  }

  return <>{fallback}</>;
}
