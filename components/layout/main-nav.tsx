import Link from "next/link";
import { Gamepad2, Heart, Library, ShoppingCart, Sparkles, UserRound } from "lucide-react";

type MainNavProps = {
  userName?: string | null;
};

const navItems = [
  { href: "/catalogo", label: "Catalogo", icon: Gamepad2 },
  { href: "/recomendaciones", label: "Recomendaciones", icon: Sparkles },
  { href: "/wishlist", label: "Wishlist", icon: Heart },
  { href: "/biblioteca", label: "Biblioteca", icon: Library },
  { href: "/carrito", label: "Carrito", icon: ShoppingCart },
];

export function MainNav({ userName }: MainNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-base font-semibold text-slate-950">
          <span className="grid size-9 place-items-center rounded-lg bg-slate-950 text-white">
            <Gamepad2 size={19} />
          </span>
          <span className="hidden sm:inline">HENRYTIC STORE GAME</span><span className="sm:hidden">HSG</span>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950"
            >
              <item.icon size={16} />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {userName ? (
            <Link
              href="/perfil"
              className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              <UserRound size={16} />
              {userName}
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
                Entrar
              </Link>
              <Link href="/registro" className="rounded-md bg-slate-950 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
                Crear cuenta
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
