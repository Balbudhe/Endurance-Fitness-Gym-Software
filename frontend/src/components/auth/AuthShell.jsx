import { Link } from 'react-router-dom';
import BrandLogo from '../brand/BrandLogo';

export default function AuthShell({
  title,
  subtitle,
  children,
  footer,
  highlights,
  showBack = true,
}) {
  return (
    <div className="auth-premium relative min-h-dvh w-full overflow-x-hidden bg-[#050505] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_18%_0%,rgba(212,175,55,0.2),transparent_46%),radial-gradient(ellipse_at_88%_100%,rgba(212,175,55,0.08),transparent_42%),linear-gradient(165deg,#111111_0%,#050505_52%,#000000_100%)]" />
      <div className="pointer-events-none fixed inset-0 opacity-[0.05] [background-image:linear-gradient(rgba(212,175,55,.55)_1px,transparent_1px),linear-gradient(90deg,rgba(212,175,55,.55)_1px,transparent_1px)] [background-size:52px_52px]" />

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-6xl items-center justify-center px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
        <div className="grid w-full min-w-0 max-w-[min(24rem,100%)] items-center gap-6 lg:max-w-none lg:grid-cols-2 lg:gap-14 xl:gap-20">
          <div className="auth-hero min-w-0 text-center lg:pr-4 lg:text-left">
            <BrandLogo className="mx-auto mb-4 h-auto w-[min(100%,15.5rem)] max-w-full object-contain lg:mx-0 lg:mb-6 lg:w-[19.5rem]" />
            {/* <h1 className="text-[1.65rem] font-semibold tracking-tight text-white sm:text-3xl lg:text-[2.35rem] lg:leading-[1.15]">
              {title}
            </h1> */}
            {subtitle ? (
              <p className="mx-auto mt-2 max-w-full text-sm leading-6 text-stone-400 lg:mx-0 lg:mt-3 lg:max-w-sm">
                {subtitle}
              </p>
            ) : null}
            {highlights?.length ? (
              <ul className="mt-8 hidden gap-3.5 text-sm text-stone-300 lg:grid">
                {highlights.map((item) => (
                  <li key={item} className="flex items-center gap-2.5">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4af37]" />
                    {item}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="min-w-0 w-full">
            <div className="w-full overflow-x-hidden rounded-2xl border border-[#d4af37]/25 bg-white p-5 text-slate-900 shadow-2xl shadow-black/40 sm:p-7">
              {children}
              {footer ? <div className="mt-4 text-center text-sm text-slate-500">{footer}</div> : null}
              {showBack ? (
                <p className="mt-5 text-center text-xs text-slate-400">
                  <Link to="/login" className="hover:text-slate-600">
                    Back to sign in
                  </Link>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
