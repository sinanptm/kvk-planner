import type { Hero } from "@convex/lib/heroes";
import Image from "next/image";
import { cn } from "@/lib/utils";

const RARITY_RING: Record<Hero["rarity"], string> = {
  legendary: "ring-amber-400/60",
  epic: "ring-violet-400/60",
  rare: "ring-sky-400/50",
};

// A hero's picture with a ring in its rarity colour. Size it with className.
export function HeroPortrait({ hero, className }: { hero: Hero; className?: string }) {
  return (
    <span className={cn("relative block aspect-square overflow-hidden rounded-lg bg-muted ring-2", RARITY_RING[hero.rarity], className)}>
      <Image src={`/heroes/${hero.id}.webp`} alt={hero.name} fill sizes="96px" className="object-cover" />
    </span>
  );
}
