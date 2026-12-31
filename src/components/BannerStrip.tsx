import { Link } from "react-router";
import { ArrowRight } from "lucide-react";

export interface PublicBanner {
  id: string; eyebrow: string; title: string; subtitle: string; alt: string; link: string; cta: string; tone: string;
  image: string | null; imageMobile: string | null;
  visibleDesktop?: boolean; visibleMobile?: boolean;
}

/** Compact category/checkout banner. Every word and image comes from the Banner console. */
export function BannerStrip({ banner, className = "" }: { banner: PublicBanner; className?: string }) {
  const showDesktop = banner.visibleDesktop !== false;
  const showMobile = banner.visibleMobile !== false;
  const visibility = showDesktop && showMobile ? "" : showDesktop ? "hidden md:block" : showMobile ? "md:hidden" : "hidden";
  const body = (
    <>
      {banner.image || banner.imageMobile ? (
        <picture>
          {banner.imageMobile ? <source media="(max-width: 640px)" srcSet={banner.imageMobile} /> : null}
          <img src={banner.image ?? banner.imageMobile ?? ""} alt={banner.alt || banner.title} className="absolute inset-0 size-full object-cover" loading="lazy" />
        </picture>
      ) : null}
      {banner.image || banner.imageMobile ? <span className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-transparent" aria-hidden /> : null}
      <span className={`relative flex flex-wrap items-center justify-between gap-3 p-4 ${banner.image || banner.imageMobile ? "text-white" : "bg-[var(--soft)]"}`}>
        <span className="min-w-0">
          {banner.eyebrow ? <span className={`mono block ${banner.image || banner.imageMobile ? "text-white/75" : "text-[var(--brand)]"}`}>{banner.eyebrow}</span> : null}
          <span className="display mt-0.5 block text-lg leading-tight sm:text-xl">{banner.title}</span>
          {banner.subtitle ? <span className={`mt-0.5 block max-w-2xl text-xs ${banner.image || banner.imageMobile ? "text-white/80" : "text-[var(--muted)]"}`}>{banner.subtitle}</span> : null}
        </span>
        {banner.cta ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--ink)]">{banner.cta} <ArrowRight size={13} /></span> : null}
      </span>
    </>
  );
  const base = `group relative block overflow-hidden rounded-[var(--radius)] border border-[var(--line)] ${visibility} ${className}`;
  return banner.link
    ? /^https?:\/\//i.test(banner.link)
      ? <a href={banner.link} target="_blank" rel="noopener noreferrer" className={base}>{body}</a>
      : <Link to={banner.link} className={base}>{body}</Link>
    : <div className={base}>{body}</div>;
}
