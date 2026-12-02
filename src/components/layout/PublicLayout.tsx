import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';

export function PublicLayout({
  currentPath,
  onNavigate,
  children,
}: {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { label: 'Platform', path: '/platform' },
    { label: 'Solutions', path: '/solutions' },
    { label: 'Technology', path: '/technology' },
    { label: 'About', path: '/about' },
    { label: 'Sign In', path: '/login' },
  ];

  const handleLink = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    setMobileOpen(false);
    onNavigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F9F8F4] text-[#171B18]">
      <header className="sticky top-0 z-40 bg-[#F9F8F4]/95 backdrop-blur-sm border-b border-[#E4E1D6]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => handleLink(e, '/')}
            className="font-display text-lg font-bold tracking-tight text-[#0F2A1E] whitespace-nowrap shrink-0"
          >
            QUICKPAY
          </a>

          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#3A423C]"
          >
            {navItems.map((item) => {
              const active = currentPath === item.path;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => handleLink(e, item.path)}
                  className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b ${
                    active
                      ? 'text-[#0F2A1E] border-[#0F2A1E]'
                      : 'border-transparent hover:text-[#0F2A1E] hover:border-[#E4E1D6]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/early-access"
              onClick={(e) => handleLink(e, '/early-access')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] transition-colors whitespace-nowrap shrink-0"
            >
              Request Early Access
            </a>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="md:hidden p-2.5 text-[#171B18] border border-[#E4E1D6] bg-[#FCFCF9]"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-[#E4E1D6] bg-[#FCFCF9] px-6 py-4 space-y-2">
            {navItems.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => handleLink(e, item.path)}
                className="block py-2.5 text-sm font-medium text-[#171B18] border-b border-[#F1EFE8]"
              >
                {item.label}
              </a>
            ))}
            <a
              href="/contact"
              onClick={(e) => handleLink(e, '/contact')}
              className="block py-2.5 text-sm font-medium text-[#171B18] border-b border-[#F1EFE8]"
            >
              Contact
            </a>
            <a
              href="/early-access"
              onClick={(e) => handleLink(e, '/early-access')}
              className="mt-3 block text-center px-4 py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
            >
              Request Early Access
            </a>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#E4E1D6] bg-[#F1EFE8] mt-20">
        <div className="max-w-[1200px] mx-auto px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#E4E1D6]">
            <div className="md:col-span-5 space-y-3">
              <p className="font-display text-lg font-bold tracking-tight text-[#0F2A1E]">
                QUICKPAY
              </p>
              <p className="text-sm text-[#3A423C] max-w-sm leading-relaxed">
                Intelligent Payments. Effortlessly. Merchant-first payment orchestration architecture
                for connecting, routing, monitoring, and reconciling digital payments.
              </p>
              <p className="text-xs text-[#5E6760] pt-1">
                Sandbox Environment · No live financial transactions are enabled in this release.
              </p>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-sm">
              <p className="font-display font-semibold text-[#171B18] text-xs">Platform</p>
              <ul className="space-y-2 text-[#5E6760]">
                <li>
                  <a href="/platform" onClick={(e) => handleLink(e, '/platform')} className="hover:text-[#0F2A1E]">
                    Platform Overview
                  </a>
                </li>
                <li>
                  <a href="/solutions" onClick={(e) => handleLink(e, '/solutions')} className="hover:text-[#0F2A1E]">
                    Solutions
                  </a>
                </li>
                <li>
                  <a href="/technology" onClick={(e) => handleLink(e, '/technology')} className="hover:text-[#0F2A1E]">
                    Technology
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-sm">
              <p className="font-display font-semibold text-[#171B18] text-xs">Company</p>
              <ul className="space-y-2 text-[#5E6760]">
                <li>
                  <a href="/about" onClick={(e) => handleLink(e, '/about')} className="hover:text-[#0F2A1E]">
                    About QUICKPAY
                  </a>
                </li>
                <li>
                  <a href="/early-access" onClick={(e) => handleLink(e, '/early-access')} className="hover:text-[#0F2A1E]">
                    Early Access
                  </a>
                </li>
                <li>
                  <a href="/contact" onClick={(e) => handleLink(e, '/contact')} className="hover:text-[#0F2A1E]">
                    Contact
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-sm">
              <p className="font-display font-semibold text-[#171B18] text-xs">Merchant Workspace</p>
              <ul className="space-y-2 text-[#5E6760]">
                <li>
                  <a href="/login" onClick={(e) => handleLink(e, '/login')} className="hover:text-[#0F2A1E]">
                    Console Sign In
                  </a>
                </li>
                <li>
                  <a href="/login" onClick={(e) => handleLink(e, '/login')} className="hover:text-[#0F2A1E]">
                    Sandbox Evaluation
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5E6760]">
            <p>© {new Date().getFullYear()} QUICKPAY. Merchant-First Payment Technology.</p>
            <p>Provider integrations shown in sandbox demonstration mode only.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
