import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <Link href="/" className="mb-6 inline-block text-sm font-semibold text-slate-950">
          Ludus
        </Link>
        {children}
      </div>
    </main>
  );
}
