import Link from "next/link";
import Image from "next/image";
import { Brand } from "@/components/layout/brand";

const photos = {
  hills: "https://images.unsplash.com/photo-1709116468266-031ce068e468",
  hikers: "https://images.unsplash.com/photo-1770563181834-84edf4cedb07",
  music: "https://images.unsplash.com/photo-1771616505031-2bce80a7f73f",
};
const ideas = [
  { name: "Walk the tea gardens", town: "Darjeeling", category: "Photography", photo: photos.hills, alt: "Sunlight across Darjeeling tea gardens" },
  { name: "Take the long trail", town: "Kalimpong", category: "Trekking", photo: photos.hikers, alt: "Friends hiking together on a mountain trail" },
  { name: "Bring your guitar", town: "Kurseong", category: "Music", photo: photos.music, alt: "A guitarist playing outdoors" },
];

export default function HomePage() {
  return <>
    <header className="topbar wrap"><Brand /><nav aria-label="Main navigation" className="public-nav">
      <a href="#field-guide">Field guide</a><a href="#how">How it works</a><Link href="/auth/login">Sign in</Link>
      <Link className="button compact" href="/auth/register">Join Unplan ↗</Link></nav></header>
    <main><section className="hero wrap"><div className="hero-copy">
      <p className="eyebrow"><span className="dot" /> North Bengal, India</p>
      <h1>Good company.<br /><em>Open air.</em></h1>
      <p className="intro">Find people nearby for a trail walk, a Sunday ride or a jam that runs past sunset.</p>
      <div className="actions"><Link href="/home/discover" className="button">Discover activities <span aria-hidden="true">↗</span></Link>
        <Link className="text-link" href="/home/host">Host an activity →</Link></div>
    </div><figure className="hero-photo"><Image unoptimized loading="eager" fetchPriority="high" src={photos.hikers + "?auto=format&fit=crop&w=1400&q=85"} alt={ideas[1].alt} width={1100} height={920} />
      <figcaption>On the trail <span>Photo · Timur Shakerzianov</span></figcaption></figure></section>
    <section className="categories wrap" aria-label="Activity categories">{["Trail walks", "Bike rides", "Jam sessions", "Local meetups", "Outdoor sports"].map(name => <span key={name}>{name}</span>)}</section>
    <section id="field-guide" className="section wrap"><p className="eyebrow">The local field guide</p><h2>A few ways to get out.</h2>
      <p>Illustrative plans for North Bengal. Live activities will appear in Discover.</p>
      <div className="ideas">{ideas.map(idea => <article key={idea.name}><Image unoptimized width={640} height={420}
        src={idea.photo + "?auto=format&fit=crop&w=780&q=80"} alt={idea.alt} /><p className="eyebrow">{idea.town} · {idea.category}</p><h3>{idea.name}</h3></article>)}</div>
    </section><section className="how" id="how"><div className="wrap"><h2>How Unplan works</h2><div className="steps">
      <div><h3>Find your place.</h3><p>Choose your town so Unplan knows where you call home.</p></div>
      <div><h3>Pick your interests.</h3><p>Tell people what you love doing, from biking to making music.</p></div>
      <div><h3>Meet your neighbours.</h3><p>Discover local plans as hosting opens in your area.</p></div>
    </div><Link href="/auth/register" className="button">Create your profile ↗</Link></div></section>
    </main><footer className="topbar wrap"><Brand /><span>Discover. Connect. Go.</span><Link href="/auth/login">Sign in</Link></footer>
  </>;
}
