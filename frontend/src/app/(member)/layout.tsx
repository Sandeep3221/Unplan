import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/lib/auth/server";
import { Brand } from "@/components/layout/brand";

export default async function MemberLayout({ children }: { children: ReactNode }) {
  await connection();
  if (!auth) return <main className="auth-page"><Brand /><h1>Sign-in is temporarily unavailable.</h1></main>;
  const { data, error } = await auth.getSession();
  if (error && Number(error.status) >= 500) throw Error("Authentication service unavailable");
  if (!data?.user) redirect("/auth/login");
  if (!data.user.emailVerified) redirect("/auth/verify");
  return children;
}
