"use client";

import Link from "next/link";
export default function MemberError({ reset }: { reset: () => void }) {
  return <main className="form-panel"><h1>Unable to open your account.</h1><button className="button" onClick={reset}>Try again</button> <Link href="/">Back home</Link></main>;
}
