import { notFound } from "next/navigation";
import { MemberPage } from "@/components/features/member-page";

export default async function Page({ params }: { params: Promise<{section: string}> }) {
  const { section } = await params;
  if (!["discover", "explore", "host", "my-activities", "profile"].includes(section)) notFound();
  return <MemberPage key={section} section={section} />;
}
