import { MemberHost } from "@/components/features/member-host";

export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string; communityId?: string }> }) {
  const { id, communityId } = await searchParams;
  return <MemberHost key={id ?? communityId ?? "new"} editId={id} communityId={communityId} />;
}
