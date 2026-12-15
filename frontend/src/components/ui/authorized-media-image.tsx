"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fetchAuthorizedApiBlobUrl } from "@/services/experiences";

type MountedMedia = { promise: Promise<string>; controller: AbortController; users: number };
const mountedMedia = new Map<string, MountedMedia>();

function acquireMedia(key: string, path: string) {
  const current = mountedMedia.get(key);
  if (current) {
    current.users++;
    return current;
  }
  const controller = new AbortController();
  const media = { controller, users: 1, promise: fetchAuthorizedApiBlobUrl(path, controller.signal) };
  mountedMedia.set(key, media);
  return media;
}

function releaseMedia(key: string, media: MountedMedia) {
  media.users--;
  if (media.users !== 0) return;
  mountedMedia.delete(key);
  media.controller.abort();
  void media.promise.then((url) => URL.revokeObjectURL(url), () => {});
}

export function AuthorizedMediaImage({
  apiPath,
  alt,
  className = "object-cover",
  sizes,
  priority = false,
  revision,
  loading,
  fallback = null,
}: {
  apiPath: string | null | undefined;
  alt: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  revision?: string;
  loading?: ReactNode;
  fallback?: ReactNode;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const [media, setMedia] = useState<{ key: string; url: string | null } | null>(null);
  const key = JSON.stringify([apiPath, revision]);

  useEffect(() => {
    if (!apiPath) return;
    let active = true;
    let acquired: MountedMedia | undefined;
    function start(path: string) {
      acquired = acquireMedia(key, path);
      void acquired.promise.then(
        (url) => { if (active) setMedia({ key, url }); },
        () => { if (active) setMedia({ key, url: null }); },
      );
    }

    let observer: IntersectionObserver | undefined;
    if (priority || !marker.current || typeof IntersectionObserver === "undefined") start(apiPath);
    else {
      observer = new IntersectionObserver(([entry]) => {
        if (!active || !entry.isIntersecting) return;
        observer?.disconnect();
        start(apiPath);
      }, { rootMargin: "160px" });
      observer.observe(marker.current);
    }

    return () => {
      active = false;
      observer?.disconnect();
      if (acquired) releaseMedia(key, acquired);
    };
  }, [apiPath, key, priority]);

  if (media?.url && media.key === key) {
    return (
      <Image
        unoptimized
        src={media.url}
        alt={alt}
        fill
        sizes={sizes}
        loading="eager"
        className={className}
      />
    );
  }

  return <>
    <span ref={marker} aria-hidden="true" className="pointer-events-none absolute inset-0" />
    {apiPath && media?.key !== key ? loading ?? fallback : fallback}
  </>;
}
