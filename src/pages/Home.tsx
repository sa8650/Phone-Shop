import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, BadgeCheck, Banknote, ChevronLeft, ChevronRight, PackageCheck, ShieldCheck } from "lucide-react";
import { get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import type { ProductCardData } from "../lib/types";
import { ProductGrid } from "../components/ProductCard";
import { BannerStrip } from "../components/BannerStrip";
import { Button, Stars, cx } from "../components/ui";

interface Banner { id: string; eyebrow: string; title: string; subtitle: string; alt: string; link: string; cta: string; tone: string; image: string | null; imageMobile: string | null }
interface Category { id: string; slug: string; name: string; blurb: string; products: number }
interface Section {
  key: string; label: string; heading: string; subheading: string; config: { limit?: number; items?: { title: string; body: string }[] };
  banners?: Banner[]; sideBanners?: Banner[]; categories?: Category[]; products?: ProductCardData[];
  brands?: { id: string; name: string; slug: string; products: number }[];
  items?: { title: string; body: string }[];
  reviews?: { id: string; rating: number; body: string; author: string; product: string; slug: string; created_at: number }[];
}
interface HomeData { sections: Section[]; siteName: string; tagline: string; announcement: { enabled: boolean; text: string; link: string; tone: string; position: number } }

const GRADES = [
  { grade: "A+", note: "As new. Screen and body clean, battery strong, everything works." },
  { grade: "A", note: "Light signs of use you have to look for. No cracks, no faults." },
  { grade: "B", note: "Visible marks on the body. Screen intact, tested and fully working." },
  { grade: "C", note: "Cosmetic wear and possibly a replaced part, all written on the product page." },
];

function SectionHead({ eyebrow, title, body, to, linkLabel }: { eyebrow?: string; title: string; body?: string; to?: string; linkLabel?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-3">
      <div>
        {eyebrow ? <p className="mono text-[var(--brand)]">{eyebrow}</p> : null}
        <h2 className="display mt-1 text-2xl sm:text-[1.9rem]">{title}</h2>
        {body ? <p className="mt-1 max-w-xl text-sm text-[var(--muted)]">{body}</p> : null}
      </div>
      {to ? <Link to={to} className="inline-flex items-center gap-1 text-sm font-semibold hover:text-[var(--brand)]">{linkLabel ?? "View all"} <ArrowRight size={15} /></Link> : null}
    </div>
  );
}

const TONE_CLASS: Record<string, string> = {
  ink: "bg-[var(--ink)] text-[var(--canvas)]",
  brand: "bg-[var(--brand)] text-white",
  accent: "bg-[var(--accent)] text-[var(--ink)]",
  paper: "bg-[var(--soft)] text-[var(--ink)]",
};

/** Admin-entered links may be shop paths or full addresses; both keep their normal browser behaviour. */
function BannerLink({ to, className, tabIndex, children }: { to: string; className?: string; tabIndex?: number; children: React.ReactNode }) {
  return /^https?:\/\//i.test(to)
    ? <a href={to} className={className} tabIndex={tabIndex} target="_blank" rel="noopener noreferrer">{children}</a>
    : <Link to={to} className={className} tabIndex={tabIndex}>{children}</Link>;
}

/** One large carousel with two stacked side banners, all from the banner table. */
function Hero({ section, categories }: { section: Section; categories: Category[] }) {
  const slides = section.banners ?? [];
  const sides = (section.sideBanners ?? []).slice(0, 2);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const count = slides.length;

  useEffect(() => {
    if (index >= count && count > 0) setIndex(0);
  }, [count, index]);

  useEffect(() => {
    if (count < 2 || paused) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % count), 6500);
    return () => window.clearInterval(timer);
  }, [count, paused]);

  const go = (next: number) => setIndex(((next % count) + count) % count);

  const slideContent = (banner: Banner) => (
    <>
      <picture>
        {banner.imageMobile ? <source media="(max-width: 640px)" srcSet={banner.imageMobile} /> : null}
        <img src={banner.image ?? banner.imageMobile ?? ""} alt={banner.alt || banner.title} className="size-full object-cover" loading={banner === slides[0] ? "eager" : "lazy"} />
      </picture>
      <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4 text-white sm:p-6">
        {banner.eyebrow ? <span className="mono text-white/75">{banner.eyebrow}</span> : null}
        <span className="display text-2xl leading-tight sm:text-3xl lg:text-4xl">{banner.title}</span>
        {banner.subtitle ? <span className="line-clamp-2 max-w-xl text-xs text-white/80 sm:text-sm">{banner.subtitle}</span> : null}
        {banner.cta ? <span className="mt-1.5 inline-flex w-fit items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--ink)]">{banner.cta} <ArrowRight size={13} /></span> : null}
      </span>
    </>
  );

  return (
    <section className="border-b border-[var(--line)]">
      <div className="wrap py-4 sm:py-6">
        <div className="mb-3">
          <p className="mono text-[var(--brand)]">{section.label || "Featured"}</p>
          <h1 className="display mt-0.5 text-xl sm:text-2xl">{section.heading}</h1>
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
          <div
            ref={region}
            className="group relative overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--ink)]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocusCapture={() => setPaused(true)}
            onBlurCapture={() => setPaused(false)}
            aria-roledescription="carousel"
            aria-label="Featured banners"
          >
            <div className="relative aspect-[4/3] w-full sm:aspect-[16/9]">
              {count ? (
                slides.map((banner, position) => (
                  <div key={banner.id} className={cx("absolute inset-0 transition-opacity duration-500 ease-out", position === index ? "z-10 opacity-100" : "pointer-events-none opacity-0")} aria-hidden={position !== index}>
                    {banner.link ? <BannerLink to={banner.link} className="block size-full" tabIndex={position === index ? 0 : -1}>{slideContent(banner)}</BannerLink> : <div className="size-full">{slideContent(banner)}</div>}
                  </div>
                ))
              ) : (
                <div className="grid size-full place-items-center bg-[var(--ink)] p-6 text-center text-[var(--canvas)]">
                  <div>
                    {section.label ? <p className="mono text-[var(--accent)]">{section.label}</p> : null}
                    <p className="display mt-2 text-2xl sm:text-3xl">{section.heading}</p>
                    {section.subheading ? <p className="mx-auto mt-2 max-w-md text-sm text-[var(--canvas)]/70">{section.subheading}</p> : null}
                  </div>
                </div>
              )}
            </div>

            {count > 1 ? (
              <>
                <button type="button" onClick={() => go(index - 1)} aria-label="Previous banner"
                  className="absolute left-2 top-1/2 z-20 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/65 focus-visible:bg-black/65">
                  <ChevronLeft size={18} />
                </button>
                <button type="button" onClick={() => go(index + 1)} aria-label="Next banner"
                  className="absolute right-2 top-1/2 z-20 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/65 focus-visible:bg-black/65">
                  <ChevronRight size={18} />
                </button>
                <div className="absolute inset-x-0 bottom-2 z-20 flex justify-center gap-1.5">
                  {slides.map((banner, position) => (
                    <button key={banner.id} type="button" onClick={() => go(position)} aria-label={`Show banner ${position + 1}`} aria-current={position === index}
                      className={cx("h-1.5 rounded-full transition-all", position === index ? "w-6 bg-[var(--accent)]" : "w-1.5 bg-[color-mix(in_srgb,var(--canvas)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--canvas)_85%,transparent)]")} />
                  ))}
                </div>
              </>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {sides.length ? sides.map((banner) => (
              <HeroSide key={banner.id} banner={banner} />
            )) : categories.slice(0, 2).map((category) => (
              <Link key={category.id} to={`/${category.slug}`} className="group relative flex min-h-32 flex-col justify-between overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 transition-colors hover:border-[var(--ink)] lg:flex-1">
                <span className="mono text-[var(--muted)]">{category.products} {category.products === 1 ? "product" : "products"}</span>
                <span className="display text-xl leading-tight">{category.name} <ArrowRight size={16} className="inline transition-transform group-hover:translate-x-0.5" /></span>
                {category.blurb ? <span className="line-clamp-2 text-xs text-[var(--muted)]">{category.blurb}</span> : null}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroSide({ banner }: { banner: Banner }) {
  const body = (
    <>
      {banner.image || banner.imageMobile ? (
        <picture>
          {banner.imageMobile ? <source media="(max-width: 640px)" srcSet={banner.imageMobile} /> : null}
          <img src={banner.image ?? banner.imageMobile ?? ""} alt={banner.alt || banner.title} className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" loading="lazy" />
        </picture>
      ) : null}
      {banner.image || banner.imageMobile ? <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" aria-hidden /> : null}
      <span className={cx("relative flex h-full flex-col justify-between gap-2 p-4", banner.image || banner.imageMobile ? "text-white" : TONE_CLASS[banner.tone] ?? TONE_CLASS.ink)}>
        <span>
          {banner.eyebrow ? <span className={cx("mono", banner.image || banner.imageMobile ? "text-white/75" : "opacity-70")}>{banner.eyebrow}</span> : null}
          <span className="display mt-1 block text-lg leading-tight sm:text-xl">{banner.title}</span>
          {banner.subtitle ? <span className={cx("mt-1 block text-xs", banner.image || banner.imageMobile ? "text-white/80" : "opacity-75")}>{banner.subtitle}</span> : null}
        </span>
        {banner.cta ? <span className="inline-flex w-fit items-center gap-1 text-xs font-bold">{banner.cta} <ArrowRight size={13} /></span> : null}
      </span>
    </>
  );
  const className = "group relative block min-h-32 overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] transition-colors hover:border-[var(--ink)] lg:min-h-0 lg:flex-1";
  return banner.link ? <BannerLink to={banner.link} className={className}>{body}</BannerLink> : <div className={className}>{body}</div>;
}

function Categories({ section }: { section: Section }) {
  const list = section.categories ?? [];
  return (
    <section className="wrap py-12">
      <SectionHead eyebrow={section.label} title={section.heading} body={section.subheading} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {list.map((category, index) => (
          <Link key={category.id} to={`/${category.slug}`} className="group relative flex min-h-40 flex-col justify-between overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 transition-colors hover:border-[var(--ink)]">
            <span className="mono text-[var(--muted)]">{String(index + 1).padStart(2, "0")}</span>
            <div>
              <p className="display text-lg leading-tight group-hover:text-[var(--brand)]">{category.name}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">{category.blurb}</p>
              <p className="mono mt-3 text-[var(--muted)]">{category.products} {category.products === 1 ? "product" : "products"}</p>
            </div>
            <span className="absolute right-3 top-3 text-[var(--muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--brand)]"><ArrowRight size={16} /></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const { data, error, loading } = useAsync<HomeData>(() => get<HomeData>("/home"), []);
  const { site, shop } = useSession();
  // The server already put this title in the HTML; setting it here keeps client-side visits in step.
  useDocumentTitle(site.seo.defaultTitle || site.name);
  const { push } = useToast();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);

  const subscribe = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      await post("/newsletter", { email, name: "", consent: true });
      setEmail("");
      push("You are on the list. We only write when there is something worth saying.");
    } catch (err) { push(err instanceof Error ? err.message : "The sign-up failed.", "error"); }
    finally { setSending(false); }
  };

  if (loading && !data) {
    return <div className="wrap py-16"><div className="skeleton h-64 w-full" /></div>;
  }
  if (error && !data) {
    return (
      <div className="wrap py-20 text-center">
        <p className="mono text-[var(--brand)]">The shop could not load</p>
        <h1 className="display mt-2 text-3xl">{site.general.maintenanceMode ? "We are updating the shop" : "Something is wrong at our end"}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{site.general.maintenanceMode ? site.general.maintenanceMessage : error.message}</p>
        <Button className="mt-5" onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );
  }

  const sections = data?.sections ?? [];
  const announcement = data?.announcement;
  const bar = announcement?.enabled && announcement.text ? (
    <div className={cx("wrap py-3 text-center text-sm font-semibold", announcement.tone === "accent" ? "text-[var(--ink)]" : "text-[var(--canvas)]")}
      style={{ background: announcement.tone === "brand" ? "var(--brand)" : announcement.tone === "accent" ? "var(--accent)" : "var(--ink)" }}>
      {/^https?:\/\//i.test(announcement.link)
        ? <a href={announcement.link} target="_blank" rel="noopener noreferrer">{announcement.text}</a>
        : <Link to={announcement.link || "/shop"}>{announcement.text}</Link>}
    </div>
  ) : null;
  const position = Math.max(0, Math.min(sections.length, announcement?.position ?? 0));
  const withBar = [
    ...sections.slice(0, position).map((section) => <HomeSection key={section.key} section={section} sections={sections} shop={shop} email={email} sending={sending} setEmail={setEmail} subscribe={subscribe} />),
    ...(bar ? [<div key="announcement">{bar}</div>] : []),
    ...sections.slice(position).map((section) => <HomeSection key={section.key} section={section} sections={sections} shop={shop} email={email} sending={sending} setEmail={setEmail} subscribe={subscribe} />),
  ];
  return (
    <div>
      {withBar}
    </div>
  );
}

function HomeSection({ section, sections, shop, email, sending, setEmail, subscribe }: {
  section: Section; sections: Section[]; shop: ReturnType<typeof useSession>["shop"];
  email: string; sending: boolean; setEmail: (value: string) => void; subscribe: (event: React.FormEvent) => Promise<void>;
}) {
  const renderSection = () => {
    switch (section.key) {
          case "hero": return <Hero key={section.key} section={section} categories={(sections.find((item) => item.key === "categories")?.categories ?? []) as Category[]} />;
          case "categories": return <Categories key={section.key} section={section} />;
          case "used_devices":
            return (
              <section key={section.key} className="mt-4 bg-[var(--ink)] py-12 text-[var(--canvas)]">
                <div className="wrap">
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-white/15 pb-3">
                    <div>
                      <p className="mono text-[var(--accent)]">{section.label}</p>
                      <h2 className="display mt-1 text-2xl sm:text-[1.9rem]">{section.heading}</h2>
                    </div>
                    <Link to="/shop?condition=used" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]">See every graded device <ArrowRight size={15} /></Link>
                  </div>
                  {section.products?.length ? <ProductGrid products={section.products} /> : (
                    <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-dashed border-white/25 p-6 text-sm text-[var(--canvas)]/60">
                      <p>No pre-owned device is listed right now. Check back after the next intake, or browse the new stock.</p>
                      <Link to="/shop" className="text-sm font-semibold text-[var(--accent)] underline">All products</Link>
                    </div>
                  )}
                  <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {GRADES.map((g) => (
                      <div key={g.grade} className="rounded-[calc(var(--radius)*0.7)] border border-white/15 p-3.5">
                        <p className="mono text-[var(--accent)]">Grade {g.grade}</p>
                        <p className="mt-1 text-xs text-[var(--canvas)]/70">{g.note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            );
          case "brands":
            return (
              <section key={section.key} className="wrap py-12">
                <SectionHead eyebrow={section.label} title={section.heading} body={section.subheading} />
                <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
                  {(section.brands ?? []).map((brand) => (
                    <Link key={brand.id} to={`/shop?brand=${brand.slug}`} className="display text-xl text-[var(--muted)] transition-colors hover:text-[var(--ink)]">{brand.name}<span className="mono ml-1 align-super text-[0.55rem]">{brand.products}</span></Link>
                  ))}
                </div>
              </section>
            );
          case "benefits":
            return (
              <section key={section.key} className="wrap py-14">
                <SectionHead eyebrow={section.label} title={section.heading} body={section.subheading} />
                <div className="grid gap-3 sm:grid-cols-3">
                  {(section.items ?? []).map((item, i) => (
                    <div key={item.title} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-5">
                      <span className="grid size-9 place-items-center rounded-full bg-[var(--accent)] text-sm font-bold">{i + 1}</span>
                      <p className="mt-4 font-semibold">{item.title}</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">{item.body}</p>
                    </div>
                  ))}
                </div>
              </section>
            );
          case "reviews":
            return (
              <section key={section.key} className="wrap py-12">
                <SectionHead eyebrow={section.label} title={section.heading} body={section.subheading} />
                {section.reviews?.length ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {section.reviews.map((review) => (
                      <figure key={review.id} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-5">
                        <Stars value={review.rating} />
                        <blockquote className="mt-3 text-sm leading-relaxed">“{review.body}”</blockquote>
                        <figcaption className="mt-4 border-t border-[var(--line)] pt-3 text-xs text-[var(--muted)]">
                          <span className="font-semibold text-[var(--ink)]">{review.author}</span> · verified buyer of <Link to={`/products/${review.slug}`} className="link">{review.product}</Link>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : <p className="text-sm text-[var(--muted)]">Reviews appear here once a delivered order has been reviewed and read by our team.</p>}
              </section>
            );
          case "newsletter":
            return (
              <section key={section.key} className="wrap py-12">
                <div className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--soft)] p-6 sm:p-10">
                  <div className="max-w-xl">
                    <p className="mono text-[var(--brand)]">{section.label}</p>
                    <h2 className="display mt-1 text-2xl sm:text-3xl">{section.heading}</h2>
                    <p className="mt-2 text-sm text-[var(--muted)]">{section.subheading}</p>
                    <form onSubmit={subscribe} className="mt-4 flex flex-col gap-2 sm:flex-row">
                      <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="you@example.com" aria-label="Email address" className="input sm:max-w-xs" />
                      <Button type="submit" loading={sending}>Keep me posted</Button>
                    </form>
                    <p className="mt-2 text-xs text-[var(--muted)]">New stock and price cuts, at most once a week. Ask us to stop and we take you off the list.</p>
                  </div>
                  <Banknote className="pointer-events-none absolute -bottom-6 right-4 size-40 text-[var(--ink)]/5" aria-hidden />
                </div>
              </section>
            );
          default:
            if (section.products?.length) {
              return (
                <section key={section.key} className={cx("wrap py-12", section.key === "offers" && "border-y border-[var(--line)]")}>
                  <SectionHead eyebrow={section.label} title={section.heading} body={section.subheading} to={section.key === "offers" ? "/shop?onSale=1" : "/shop"} />
                  {section.key === "offers" && section.banners?.length ? (
                    <div className="mb-4 grid gap-3 sm:grid-cols-2">{section.banners.map((banner) => <BannerStrip key={banner.id} banner={banner} />)}</div>
                  ) : null}
                  <ProductGrid products={section.products} />
                </section>
              );
            }
            return null;
        }
  }
  return (
    <div>
      {renderSection()}

      <section className="wrap pb-8">
        <div className="grid gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-5 sm:grid-cols-3">
          <div className="flex items-start gap-3"><PackageCheck size={18} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-sm font-semibold">Tracking written by the people packing your order</p><p className="text-xs text-[var(--muted)]">Each step and courier number comes from our staff, on the order page.</p></div></div>
          <div className="flex items-start gap-3"><ShieldCheck size={18} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-sm font-semibold">{shop.afterSales.returnWindowDays}-day returns</p><p className="text-xs text-[var(--muted)]">Unused, with the box and accessories.</p></div></div>
          <div className="flex items-start gap-3"><BadgeCheck size={18} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-sm font-semibold">Advance payments verified by hand</p><p className="text-xs text-[var(--muted)]">A wallet or bank transfer is marked paid only after our team matches it to the statement.</p></div></div>
        </div>
      </section>
    </div>
  );
}
