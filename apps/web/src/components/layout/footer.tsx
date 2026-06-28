'use client';

import Link from 'next/link';
import { ShoppingBag, Github, Twitter, Linkedin } from 'lucide-react';
import { Separator } from '@/components/ui/separator';

const footerLinks = {
  Shop: [
    { label: 'All Products', href: '/search' },
    { label: 'Categories', href: '/categories' },
    { label: 'Featured', href: '/search?sort=popular' },
    { label: 'New Arrivals', href: '/search?sort=newest' },
  ],
  Sellers: [
    { label: 'Become a Seller', href: '/sellers/apply' },
    { label: 'Seller Dashboard', href: '/seller/dashboard' },
    { label: 'Seller Guidelines', href: '/seller/guidelines' },
  ],
  Support: [
    { label: 'Help Center', href: '/help' },
    { label: 'Contact Us', href: '/contact' },
    { label: 'Returns Policy', href: '/returns' },
    { label: 'Shipping Info', href: '/shipping' },
  ],
  Company: [
    { label: 'About Us', href: '/about' },
    { label: 'Privacy Policy', href: '/privacy' },
    { label: 'Terms of Service', href: '/terms' },
  ],
};

export function Footer() {
  return (
    <footer className="border-t bg-muted/30">
      <div className="container py-12">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center gap-2 font-bold text-lg">
              <ShoppingBag className="h-5 w-5 text-primary" />
              Nexus
            </Link>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              The enterprise multi-vendor marketplace. Shop from thousands of verified sellers.
            </p>
            <div className="mt-4 flex gap-3">
              <a href="#" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="GitHub">
                <Github className="h-4 w-4" />
              </a>
              <a href="#" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="Twitter">
                <Twitter className="h-4 w-4" />
              </a>
              <a href="#" className="text-muted-foreground hover:text-foreground transition-colors" aria-label="LinkedIn">
                <Linkedin className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* Link groups */}
          {Object.entries(footerLinks).map(([group, links]) => (
            <div key={group}>
              <h3 className="text-sm font-semibold">{group}</h3>
              <ul className="mt-3 space-y-2">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <Separator className="my-8" />

        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <p className="text-sm text-muted-foreground">
            © {new Date().getFullYear()} Nexus Commerce. All rights reserved.
          </p>
          <p className="text-sm text-muted-foreground">
            Built with Next.js 15 · NestJS · PostgreSQL
          </p>
        </div>
      </div>
    </footer>
  );
}
