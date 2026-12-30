import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, BadgeCheck, Banknote, PackageCheck, ShieldCheck, Truck } from "lucide-react";
import { get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import type { ProductCardData } from "../lib/types";
import { ProductGrid } from "../components/ProductCard";
import { Button, Stars, cx } from "../components/ui";

interface Banner { id: string; eyebrow: string; title: string; subtitle: string; link: string; cta: string; tone: string; image: string | null }
interface Category { id: string; slug: string; name: string; blurb: string; products: number }
interface Section {
  key: string; label: string; heading: string; subheading: string; config: { limit?: number; items?: { title: string; body: string }[] };
  banners?: Banner[]; categories?: Category[]; products?: ProductCardData[];
  brands?: { id: string; name: string; slug: string; products: number }[];
  items?: { title: string; body: string }[];
  reviews?: { id: string; rating: number; body: string; author: string; product: string; slug: string; created_at: number }[];
}
interface HomeData { sections: Section[]; siteName: string; tagline: string }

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

function Hero({ section }: { section: Section }) {
  const banner = section.banners?.[0];
  return (
    <section className="border-b border-[var(--line)]">
      <div className="wrap grid gap-8 py-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-end lg:py-16">
        <div className="rise">
          <p className="mono text-[var(--brand)]">One shop · Dhaka · Delivery to 64 districts</p>
          <h1 className="display mt-3 text-[clamp(2.6rem,7vw,5.4rem)]">
            {section.heading}
          </h1>
          <p className="mt-4 max-w-xl text-base text-[var(--muted)] sm:text-lg">{section.subheading}</p>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Link to="/shop" className="btn btn-primary btn-lg">Shop everything <ArrowRight size={16} /></Link>
            <Link to="/shop?condition=used" className="btn btn-ghost btn-lg">Certified pre-owned</Link>
          </div>
          <dl className="mt-8 grid max-w-xl grid-cols-2 gap-x-6 gap-y-3 border-t border-[var(--line)] pt-5 sm:grid-cols-3">
            {[
              { icon: <Truck size={15} />, title: "Courier everywhere", body: "Fee shown before you pay" },
              { icon: <ShieldCheck size={15} />, title: "Written warranty", body: "From 7 days on accessories" },
              { icon: <BadgeCheck size={15} />, title: "Checked by hand", body: "Every used device tested" },
            ].map((item) => (
              <div key={item.title} className="flex gap-2">
                <span className="mt-0.5 text-[var(--brand)]">{item.icon}</span>
                <div><dt className="text-[0.8rem] font-semibold">{item.title}</dt><dd className="text-[0.72rem] text-[var(--muted)]">{item.body}</dd></div>
              </div>
            ))}
          </dl>
        </div>
        <div className="relative">
          {banner?.image ? (
            <Link to={banner.link || "/shop"} className="group relative block overflow-hidden rounded-[var(--radius)]">
              <img src={banner.image} alt={banner.title} className="aspect-[4/5] w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-5 text-white">
                {banner.eyebrow ? <p className="mono text-white/70">{banner.eyebrow}</p> : null}
                <p className="display mt-1 text-2xl">{banner.title}</p>
                {banner.subtitle ? <p className="mt-1 text-sm text-white/80">{banner.subtitle}</p> : null}
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]">{banner.cta || "Look inside"} <ArrowRight size={14} /></span>
              </div>
            </Link>
          ) : (
            <div className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]">
              <div className="grid-lines absolute inset-0 opacity-[0.14]" aria-hidden />
              <div className="relative p-6 sm:p-8">
                <p className="mono text-[var(--accent)]">The condition card</p>
                <p className="display mt-2 text-3xl">New, or honestly used.</p>
                <p className="mt-2 text-sm text-[var(--canvas)]/70">A used phone is never sold as new here. Each one carries a grade, battery health and what is in the box.</p>
                <ul className="mt-6 divide-y divide-white/10 border-t border-white/10 text-sm">
                  {GRADES.map((g) => (
                    <li key={g.grade} className="flex items-start gap-3 py-2.5">
                      <span className="mono mt-0.5 w-7 shrink-0 text-[var(--accent)]">{g.grade}</span>
                      <span className="text-[var(--canvas)]/75">{g.note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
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
  return (
    <div>
      {sections.map((section) => {
        switch (section.key) {
          case "hero": return <Hero key={section.key} section={section} />;
          case "categories": return <Categories key={section.key} section={section} />;
          case "used_devices":
            return (
              <section key={section.key} className="mt-4 bg-[var(--ink)] py-12 text-[var(--canvas)]">
                <div className="wrap">
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-white/15 pb-3">
                    <div>
                      <p className="mono text-[var(--accent)]">{section.label}</p>
                      <h2 className="display mt-1 text-2xl sm:text-[1.9rem]">{section.heading}</h2>
                      <p className="mt-1 max-w-xl text-sm text-[var(--canvas)]/65">{section.subheading}</p>
                    </div>
                    <Link to="/shop?condition=used" className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]">See every graded device <ArrowRight size={15} /></Link>
                  </div>
                  {section.products?.length ? <ProductGrid products={section.products} /> : (
                    <p className="rounded-[var(--radius)] border border-dashed border-white/25 p-6 text-sm text-[var(--canvas)]/60">No pre-owned device is on the shelf right now. New stock arrives every week.</p>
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
                    <p className="mt-2 text-xs text-[var(--muted)]">Stock drops and honest price cuts. Unsubscribe with one click.</p>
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
                  <ProductGrid products={section.products} />
                </section>
              );
            }
            return null;
        }
      })}

      <section className="wrap pb-8">
        <div className="grid gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-5 sm:grid-cols-3">
          <div className="flex items-start gap-3"><PackageCheck size={18} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-sm font-semibold">Order tracking that matches reality</p><p className="text-xs text-[var(--muted)]">Status and courier details come from our staff, never invented.</p></div></div>
          <div className="flex items-start gap-3"><ShieldCheck size={18} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-sm font-semibold">{shop.afterSales.returnWindowDays}-day returns</p><p className="text-xs text-[var(--muted)]">Unused items, in the box, within the window.</p></div></div>
          <div className="flex items-start gap-3"><BadgeCheck size={18} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-sm font-semibold">Payments checked by hand</p><p className="text-xs text-[var(--muted)]">A wallet transfer is marked paid only after our team verifies it.</p></div></div>
        </div>
      </section>
    </div>
  );
}
