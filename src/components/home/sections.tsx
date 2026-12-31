import Link from "next/link";
import * as Icons from "lucide-react";
import { ArrowRight, Check, Quote } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Stars } from "@/components/ui/misc";
import { ProductGrid } from "@/components/products/product-card";
import { NewsletterForm } from "@/components/home/newsletter-form";
import { SearchBox } from "@/components/layout/search-box";
import { getCategories, getFaqs, getPlans, getRecentReviews, productsForSection } from "@/lib/data/catalog";
import { cn, convertFromBdt, formatMoney, type Currency } from "@/lib/utils";
import type { Tables } from "@/types/database";

type Section = Tables<"homepage_sections">;
type Ctx = { currency: Currency; usdRate: number; locale: "en" | "bn"; subscribeLabel: string };

function iconFor(name: string | null | undefined) {
  const key = (name ?? "package")
    .split("-")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("") as keyof typeof Icons;
  const I = Icons[key] as Icons.LucideIcon | undefined;
  return I ?? Icons.Package;
}

function SectionHead({ title, subtitle, href }: { title?: string | null; subtitle?: string | null; href?: string }) {
  if (!title) return null;
  return (
    <div className="mb-7 flex items-end justify-between gap-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
        {subtitle ? <p className="mt-1.5 text-muted">{subtitle}</p> : null}
      </div>
      {href ? (
        <Link href={href} className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline sm:inline-flex">
          View all <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}

function Hero({ s }: { s: Section }) {
  const c = s.content as { primary_cta?: { label: string; href: string }; secondary_cta?: { label: string; href: string }; stats?: { label: string; value: string }[] };
  return (
    <section className="relative overflow-hidden border-b border-line bg-white">
      <div className="pointer-events-none absolute -right-32 -top-32 size-[480px] rounded-full bg-brand-100/60 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-40 -left-24 size-[380px] rounded-full bg-pink-100/50 blur-3xl" aria-hidden />
      <div className="container-page relative py-16 sm:py-24">
        <div className="max-w-3xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <Icons.Sparkles className="size-3.5" aria-hidden /> Developer marketplace
          </p>
          <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">
            {s.title?.split(" ").slice(0, -2).join(" ")} <span className="brand-gradient-text">{s.title?.split(" ").slice(-2).join(" ")}</span>
          </h1>
          {s.subtitle ? <p className="mt-5 max-w-2xl text-lg leading-8 text-muted">{s.subtitle}</p> : null}
          <SearchBox placeholder="What are you looking for? e.g. e-commerce, Laravel, WordPress…" className="mt-7 max-w-2xl [&_input]:h-14 [&_input]:rounded-xl [&_input]:border-brand-100 [&_input]:bg-white [&_input]:text-base [&_input]:shadow-[var(--shadow-card-hover)]" />
          <div className="mt-8 flex flex-wrap gap-3">
            {c.primary_cta ? (
              <Link href={c.primary_cta.href} className={buttonVariants({ size: "lg" })}>
                {c.primary_cta.label} <ArrowRight aria-hidden />
              </Link>
            ) : null}
            {c.secondary_cta ? (
              <Link href={c.secondary_cta.href} className={buttonVariants({ size: "lg", variant: "gradientOutline" })}>
                {c.secondary_cta.label}
              </Link>
            ) : null}
          </div>
        </div>
        {c.stats?.length ? (
          <dl className="mt-12 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3">
            {c.stats.map((st) => (
              <div key={st.label} className="rounded-xl border border-line bg-white/80 p-4">
                <dt className="text-xs uppercase tracking-wide text-muted">{st.label}</dt>
                <dd className="mt-1 font-semibold">{st.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}

async function Categories({ s, ctx }: { s: Section; ctx: Ctx }) {
  const cats = (await getCategories()).filter((c) => c.is_featured && !c.parent_id);
  if (!cats.length) return null;
  return (
    <section className="container-page py-14">
      <SectionHead title={s.title} subtitle={s.subtitle} href="/categories" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cats.map((c) => {
          const I = iconFor(c.icon);
          return (
            <li key={c.id}>
              <Link href={`/categories/${c.slug}`} className="flex h-full items-center gap-3 rounded-xl border border-line bg-white p-4 transition hover:border-brand-200 hover:shadow-[var(--shadow-card)]">
                <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                  <I className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-semibold leading-tight">{ctx.locale === "bn" && c.name_bn ? c.name_bn : c.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function Products({ s, ctx }: { s: Section; ctx: Ctx }) {
  const content = s.content as { filter?: string; limit?: number; categories?: string[] };
  const products = await productsForSection(content);
  if (!products.length) return null;
  const href =
    content.filter === "best_selling" ? "/products?sort=popular" : content.filter === "category" && content.categories?.[0] ? `/categories/${content.categories[0]}` : "/products";
  return (
    <section className="container-page py-10">
      <SectionHead title={s.title} subtitle={s.subtitle} href={href} />
      <ProductGrid products={products} currency={ctx.currency} usdRate={ctx.usdRate} locale={ctx.locale} />
    </section>
  );
}

async function Membership({ s, ctx }: { s: Section; ctx: Ctx }) {
  const plans = await getPlans();
  const c = s.content as { cta?: { label: string; href: string } };
  return (
    <section className="container-page py-14">
      <div className="brand-gradient overflow-hidden rounded-2xl p-8 text-white sm:p-12">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">{s.title}</h2>
            {s.subtitle ? <p className="mt-3 text-white/85">{s.subtitle}</p> : null}
            {c.cta ? (
              <Link href={c.cta.href} className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 font-semibold text-brand-700 hover:bg-brand-50">
                {c.cta.label} <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : null}
          </div>
          <ul className="grid gap-3 sm:grid-cols-3">
            {plans.map((p) => (
              <li key={p.id} className={cn("rounded-xl bg-white/10 p-4 ring-1 ring-white/25", p.is_popular && "bg-white/20 ring-white/60")}>
                <p className="text-sm font-semibold">{p.name}</p>
                <p className="mt-2 text-2xl font-extrabold">{formatMoney(convertFromBdt(Number(p.sale_price ?? p.price), ctx.currency, ctx.usdRate), ctx.currency)}</p>
                <p className="text-xs text-white/75">{p.interval === "lifetime" ? "one-time" : `per ${p.interval === "monthly" ? "month" : "year"}`}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Features({ s }: { s: Section }) {
  const items = ((s.content as { items?: { icon: string; title: string; text: string }[] }).items ?? []).slice(0, 8);
  return (
    <section className="container-page py-14">
      <SectionHead title={s.title} subtitle={s.subtitle} />
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((it) => {
          const I = iconFor(it.icon);
          return (
            <li key={it.title} className="rounded-xl border border-line bg-white p-6">
              <span className="brand-gradient grid size-11 place-items-center rounded-lg text-white">
                <I className="size-5" aria-hidden />
              </span>
              <h3 className="mt-4 font-semibold">{it.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-muted">{it.text}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function Reviews({ s }: { s: Section }) {
  const reviews = await getRecentReviews((s.content as { limit?: number }).limit ?? 6);
  if (!reviews.length) return null;
  return (
    <section className="container-page py-14">
      <SectionHead title={s.title} subtitle={s.subtitle} />
      <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {reviews.map((r) => (
          <li key={r.id} className="flex flex-col rounded-xl border border-line bg-white p-6">
            <Quote className="size-6 text-brand-200" aria-hidden />
            <Stars rating={r.rating} className="mt-3" />
            <p className="mt-3 flex-1 text-sm leading-6 text-ink-soft">{r.body}</p>
            <p className="mt-4 text-sm font-semibold">
              {r.reviewer_name}
              {r.is_demo ? <span className="ml-2 rounded bg-surface px-1.5 py-0.5 text-[10px] uppercase text-muted ring-1 ring-line">Demo</span> : null}
            </p>
            {r.products ? (
              <Link href={`/products/${r.products.slug}`} className="text-xs text-muted hover:text-brand-700">
                {r.products.title}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function FaqList({ title }: { title?: string | null }) {
  const faqs = await getFaqs();
  if (!faqs.length) return null;
  return (
    <section className="container-page py-14">
      <div className="mx-auto max-w-3xl">
        {title ? <h2 className="mb-7 text-center text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2> : null}
        <div className="divide-y divide-line rounded-xl border border-line bg-white">
          {faqs.map((f) => (
            <details key={f.id} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                {f.question}
                <Icons.Plus className="size-4 shrink-0 text-brand-600 transition group-open:rotate-45" aria-hidden />
              </summary>
              <p className="mt-3 text-sm leading-6 text-muted">{f.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Newsletter({ s, ctx }: { s: Section; ctx: Ctx }) {
  return (
    <section className="container-page py-14">
      <div className="rounded-2xl bg-ink px-6 py-12 text-center text-white sm:px-12">
        <h2 className="text-2xl font-bold sm:text-3xl">{s.title}</h2>
        {s.subtitle ? <p className="mt-2 text-white/70">{s.subtitle}</p> : null}
        <NewsletterForm label={ctx.subscribeLabel} />
      </div>
    </section>
  );
}

export function PlanBenefits({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5 text-sm">
      {items.map((b) => (
        <li key={b} className="flex gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> {b}
        </li>
      ))}
    </ul>
  );
}

export function HomeSection({ s, ctx }: { s: Section; ctx: Ctx }) {
  switch (s.type) {
    case "hero":
      return <Hero s={s} />;
    case "categories":
      return <Categories s={s} ctx={ctx} />;
    case "products":
      return <Products s={s} ctx={ctx} />;
    case "membership":
      return <Membership s={s} ctx={ctx} />;
    case "features":
      return <Features s={s} />;
    case "reviews":
      return <Reviews s={s} />;
    case "faq":
      return <FaqList title={s.title} />;
    case "newsletter":
      return <Newsletter s={s} ctx={ctx} />;
    default:
      return null;
  }
}
