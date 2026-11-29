import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="brand-gradient-text text-7xl font-extrabold">404</p>
        <h1 className="mt-4 text-2xl font-bold">Page not found</h1>
        <p className="mt-2 text-muted">The page you&apos;re looking for doesn&apos;t exist or was moved.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/" className={buttonVariants()}>
            Go home
          </Link>
          <Link href="/products" className={buttonVariants({ variant: "outline" })}>
            Browse products
          </Link>
        </div>
      </div>
    </main>
  );
}
