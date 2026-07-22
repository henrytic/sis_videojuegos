"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gamepad2, Heart, Library, ShoppingCart, Sparkles, UserRound, Search, SlidersHorizontal } from "lucide-react";

type MainNavProps = {
  userName?: string | null;
};

const navItems = [
  { href: "/catalogo", label: "Catálogo", icon: Gamepad2 },
  { href: "/recomendaciones", label: "Recomendaciones", icon: Sparkles },
  { href: "/wishlist", label: "Wishlist", icon: Heart },
  { href: "/biblioteca", label: "Biblioteca", icon: Library },
  { href: "/carrito", label: "Carrito", icon: ShoppingCart },
];

export function MainNav({ userName }: MainNavProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b1120]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Brand Logo */}
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="relative flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 via-blue-600 to-violet-600 shadow-lg shadow-cyan-500/20 transition-transform group-hover:scale-105">
            <Gamepad2 className="size-5 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-base font-bold tracking-tight text-white group-hover:text-cyan-400">
              HENRYTIC <span className="text-cyan-400">STORE</span>
            </span>
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Digital Gaming</span>
          </div>
        </Link>

        {/* Navigation Links */}
        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold tracking-wide transition-all ${
                  isActive
                    ? "bg-slate-800 text-cyan-400 shadow-sm shadow-cyan-500/10 border border-slate-700/60"
                    : "text-slate-300 hover:bg-slate-800/50 hover:text-white"
                }`}
              >
                <Icon className={`size-4 ${isActive ? "text-cyan-400" : "text-slate-400"}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* User Actions & Search */}
        <div className="flex items-center gap-3">
          <Link
            href="/catalogo"
            className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-400 hover:border-slate-700 hover:text-slate-200 lg:flex"
          >
            <Search className="size-3.5 text-slate-500" />
            <span>Buscar juegos...</span>
          </Link>

          {userName ? (
            <div className="flex items-center gap-2">
              <Link
                href="/onboarding"
                title="Afinar gustos de recomendación"
                className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition-colors hover:border-cyan-500/50 hover:text-cyan-400"
              >
                <SlidersHorizontal className="size-4" />
              </Link>
              <Link
                href="/perfil"
                className="inline-flex items-center gap-2.5 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-3.5 py-1.5 text-xs font-semibold text-cyan-300 transition-all hover:border-cyan-500/60 hover:bg-cyan-900/40 shadow-sm shadow-cyan-500/10"
              >
                <div className="flex size-6 items-center justify-center rounded-full bg-cyan-500/20 text-cyan-400">
                  <UserRound className="size-3.5" />
                </div>
                <span className="max-w-[100px] truncate">{userName}</span>
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Iniciar sesión
              </Link>
              <Link
                href="/registro"
                className="relative inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-1.5 text-xs font-bold text-white shadow-md shadow-cyan-500/20 transition-transform hover:scale-[1.02] hover:brightness-110 active:scale-[0.98]"
              >
                Crear cuenta
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

