import Link from "next/link";

export function Brand() {
  return <Link href="/" aria-label="Unplan home" className="brand"><span aria-hidden="true" className="sun">✳</span>unplan</Link>;
}
