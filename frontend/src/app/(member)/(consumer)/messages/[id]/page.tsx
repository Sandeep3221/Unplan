import { MemberThread } from "@/components/features/member-thread";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MemberThread key={id} id={id} />;
}
