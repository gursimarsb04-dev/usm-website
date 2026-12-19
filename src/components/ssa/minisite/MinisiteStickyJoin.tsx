'use client';
// Mobile-only bar that appears once the hero scrolls away, so the main
// action is always one tap away (the GDG / link-in-bio "Join" pattern).
import { useEffect, useState } from 'react';

export default function MinisiteStickyJoin({ label, href }: { label: string; href: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const hero = document.getElementById('minisite-hero');
    const join = document.getElementById('join');
    if (!hero) return;
    let heroGone = false;
    let joinVisible = false;
    const update = () => setShow(heroGone && !joinVisible);
    const a = new IntersectionObserver(([e]) => {
      heroGone = !e.isIntersecting;
      update();
    });
    const b = new IntersectionObserver(([e]) => {
      joinVisible = e.isIntersecting;
      update();
    });
    a.observe(hero);
    if (join) b.observe(join);
    return () => {
      a.disconnect();
      b.disconnect();
    };
  }, []);

  const external = !href.startsWith('#') && !href.startsWith('/');
  return (
    <div
      aria-hidden={!show}
      className={`fixed inset-x-0 bottom-0 z-40 p-3 transition-transform duration-300 lg:hidden ${show ? 'translate-y-0' : 'translate-y-full'}`}
    >
      <a
        href={href}
        tabIndex={show ? 0 : -1}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="flex min-h-[52px] w-full items-center justify-center rounded-full bg-sc-secondary font-display font-semibold text-sc-on-secondary shadow-xl shadow-black/25"
      >
        {label}
      </a>
    </div>
  );
}
