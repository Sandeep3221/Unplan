import { notFound } from "next/navigation";
import { MemberPage } from "@/components/features/member-page";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ id?: string; communityId?: string }>;
}) {
  const { section } = await params;
  if (
    !["discover", "explore", "communities", "host", "my-activities", "profile"].includes(section)
  ) {
    notFound();
  }
  const { id, communityId } = await searchParams;
  return <MemberPage key={section} section={section} editId={id} communityId={communityId} />;
}
