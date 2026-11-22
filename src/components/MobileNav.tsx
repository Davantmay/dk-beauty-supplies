import { useEffect, useRef, useState } from 'react';

interface Props {
  categories: { slug: string; name: string }[];
  contactUrl: string;
  currentPath: string;
  activeCat?: string | null;
}

const LINK =
  'block rounded-lg px-4 py-3 text-base font-semibold text-neutral-100 hover:bg-charcoal-700 hover:text-gold-300';
const LINK_ACTIVE = ' bg-charcoal-700 text-gold-300 border-l-2 border-gold-400';

/** Mobile hamburger + slide-in drawer. Closes on backdrop, Esc and nav. */
export default function MobileNav({ categories, contactUrl, currentPath, activeCat }: Props) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  const isActive = (href: string) => currentPath === href;
  const active = (href: string) => (isActive(href) ? LINK_ACTIVE : '');

  return (
    <div className="md:hidden">
      <button
        ref={btnRef}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? 'Close menu' : 'Open menu'}
        onClick={() => setOpen((v) => !v)}
        className="w-10 h-10 rounded-full bg-charcoal-700 hover:bg-charcoal-600 flex items-center justify-center"
      >
        {open ? (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/50"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <nav
            id="mobile-nav"
            aria-label="Site navigation"
            className="fixed top-0 right-0 bottom-0 z-50 w-72 max-w-[85vw] bg-charcoal-900 border-l border-charcoal-700 shadow-2xl overflow-y-auto p-4 pt-16"
          >
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="absolute top-3 right-3 w-10 h-10 rounded-full bg-charcoal-700 hover:bg-charcoal-600 flex items-center justify-center"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>

            <a
              href="/"
              className={LINK + active('/')}
              aria-current={isActive('/') ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              Home
            </a>
            <a
              href="/shop"
              className={LINK + active('/shop')}
              aria-current={isActive('/shop') && !activeCat ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              Shop
            </a>

            <p className="mt-4 px-4 text-xs font-bold uppercase tracking-wider text-neutral-500">
              Categories
            </p>
            {categories.map((c) => {
              const catActive = currentPath === '/shop' && activeCat === c.slug;
              return (
                <a
                  key={c.slug}
                  href={`/shop?cat=${c.slug}`}
                  className={LINK + (catActive ? LINK_ACTIVE : '')}
                  aria-current={catActive ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                >
                  {c.name}
                </a>
              );
            })}

            <p className="mt-4 px-4 text-xs font-bold uppercase tracking-wider text-neutral-500">
              Store
            </p>
            <a href="/#about" className={LINK} onClick={() => setOpen(false)}>About</a>
            <a
              href={contactUrl}
              target="_blank"
              rel="noopener"
              className={LINK}
              onClick={() => setOpen(false)}
            >
              Contact us on WhatsApp
            </a>
          </nav>
        </>
      )}
    </div>
  );
}
