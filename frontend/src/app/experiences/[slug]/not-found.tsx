import { PrivateExperienceFallback } from "@/components/features/private-experience-fallback";
import { PublicNav } from "@/components/features/landing/public-nav";

export default function ExperienceNotFound() {
  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <PublicNav />
      <PrivateExperienceFallback />
    </div>
  );
}
