'use client';

import CatalogImage from '@/components/ui/CatalogImage';
import { PUBLIC_BRAND_LOGO } from '@/lib/brand-assets';

import { useCart } from '@/components/store/CartContext';
import { supabase } from '@/lib/supabase';
import { isSuperAdminEmail } from '@/lib/superadmin';
import { Heart,Menu,ShoppingCart,UserRound,X } from 'lucide-react';
import Link from '@/components/OnDemandLink';
import { useSearchParams } from 'next/navigation';
import { Suspense,useEffect,useRef,useState } from 'react';
import CategoryDropdown from './CategoryDropdown';
import ComparisonTray from '@/components/ComparisonTray';
import SearchBar from './SearchBar';

export default function MarketplaceHeader() {
  return <MarketplaceHeaderInner />;
}

// Only the active-filter highlight depends on searchParams. Suspending the
// entire header replaced 73px with a much taller mobile header after hydration.
function HeaderQueryState({ onChange }: { onChange: (value: string) => void }) {
  const params = useSearchParams();
  const query = params?.toString() || '';
  useEffect(() => { onChange(query); }, [query, onChange]);
  return null;
}

function MarketplaceHeaderInner() {
  const { items, toggleCart, total } = useCart();
  const [query, setQuery] = useState('');
  const searchParams = new URLSearchParams(query);
  const [isMounted, setIsMounted] = useState(false);
  const [accountAreaHref, setAccountAreaHref] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  const currentCategoria = searchParams?.get('categoria');
  const currentSort = searchParams?.get('sort');
  const currentFilter = searchParams?.get('filter');
  const quickCategories = [
    { href: '/buscar?sort=popular', label: 'Mais vendidos', active: currentSort === 'popular' },
    { href: '/buscar?categoria=ensino-fundamental', label: 'Ensino fundamental', active: currentCategoria === 'ensino-fundamental' },
    { href: '/buscar?categoria=jogos', label: 'Jogos e recursos', active: currentCategoria === 'jogos' },
    { href: '/buscar?filter=plr', label: 'Revenda autorizada', active: currentFilter === 'plr' },
  ];

  useEffect(() => {
    const mountTimer = window.setTimeout(() => setIsMounted(true), 0);
    const resolveArea = (user?: { email?: string | null; user_metadata?: Record<string, unknown> } | null) => {
      if (isSuperAdminEmail(user?.email)) return '/admin';
      const role = typeof user?.user_metadata?.role === 'string' ? user.user_metadata.role : localStorage.getItem('educalizando_active_role');
      if (role === 'affiliate') return '/dashboard/afiliacoes';
      if (role === 'creator' || localStorage.getItem('educalizando_creator_session')) return '/dashboard';
      return '/cliente/dashboard';
    };
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) setAccountAreaHref(resolveArea(data.session.user));
      else if (localStorage.getItem('educalizando_creator_session') || localStorage.getItem('educalizando_student_session') || localStorage.getItem('educalizando_session')) setAccountAreaHref(resolveArea());
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccountAreaHref(session?.user ? resolveArea(session.user) : null);
    });
    return () => {
      window.clearTimeout(mountTimer);
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  const cartItemsCount = isMounted ? items.reduce((acc, item) => acc + item.quantity, 0) : 0;
  return (
    <><ComparisonTray/><header className="marketplace-header w-full sticky top-0 z-50 bg-white/95 backdrop-blur-lg border-b border-slate-100">
      <Suspense fallback={null}><HeaderQueryState onChange={setQuery} /></Suspense>
      {cartItemsCount > 0 && (
        <Link href="/carrinho" className="flex min-h-8 items-center justify-center gap-1.5 bg-emerald-600 px-3 py-1 text-center text-[11px] font-bold text-white sm:text-xs">
          <span aria-hidden="true">🎁</span>
          <span>Seu carrinho: {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total)}.</span>
          <span className="underline underline-offset-2">Ver ofertas</span>
        </Link>
      )}
      <div className="py-3 sm:py-4">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 md:gap-4">
          
          {/* Esquerda: Logo */}
          <div className="flex items-center justify-between w-full md:w-auto">
            <Link href="/" className="flex items-center cursor-pointer group shrink-0">
              <CatalogImage
                src={PUBLIC_BRAND_LOGO}
                width={504} height={168} loading="eager"
                alt="Educalizando"
                className="h-10 sm:h-11 w-auto object-contain transition-transform group-hover:scale-[1.02]"
                style={{ width: 'auto', height: '42px' }}
              />
            </Link>
            
            <div className="flex md:hidden items-center gap-1">
              <Link href="/cliente/favoritos" aria-label="Meus favoritos, lojas e novidades" className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-rose-600 hover:bg-rose-50"><Heart className="h-5 w-5" /></Link>
              <button
                ref={mobileMenuButtonRef}
                type="button"
                onClick={() => setMobileMenuOpen((open) => !open)}
                aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
                aria-expanded={mobileMenuOpen}
                aria-controls="marketplace-mobile-menu"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-full p-2 text-slate-500 transition-colors hover:bg-slate-50 hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <Link
                href={accountAreaHref || '/entrar'}
                aria-label={accountAreaHref ? 'Acessar minha área' : 'Entrar ou criar conta'}
                className="flex min-h-11 min-w-11 items-center justify-center p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-50 rounded-full transition-colors"
              >
                <UserRound className="w-5 h-5" />
              </Link>
              <button onClick={toggleCart} aria-label="Abrir carrinho" className="min-h-11 min-w-11 p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-50 rounded-full transition-colors relative">
                <ShoppingCart className="w-6 h-6" />
                {cartItemsCount > 0 && (
                  <span className="absolute top-0 right-0 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white border-2 border-white">
                    {cartItemsCount > 9 ? '9+' : cartItemsCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Centro: Barra de Pesquisa Global */}
          <div className="flex-1 w-full max-w-2xl px-0 md:px-6">
            <SearchBar />
          </div>

          {/* Direita: Ações do Usuário */}
          <div className="hidden md:flex items-center gap-3">
            <Link href="/cliente/favoritos" aria-label="Meus favoritos, lojas e novidades" title="Meus favoritos e lojas" className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-rose-600 hover:bg-rose-50"><Heart className="h-5 w-5" /></Link>
            {accountAreaHref ? (
              <Link href={accountAreaHref} className="text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 px-6 py-2.5 rounded-full transition-all shadow-md shadow-blue-500/20">
                Acessar minha área
              </Link>
            ) : <>
              <Link href="/cadastro" className="text-sm font-semibold text-slate-600 hover:text-blue-600 hover:bg-blue-50 px-4 py-2.5 rounded-full transition-all border border-transparent hover:border-blue-100">Criar Conta</Link>
              <Link href="/entrar" className="text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 px-6 py-2.5 rounded-full transition-all shadow-md shadow-blue-500/20">Entrar</Link>
            </>}
            
            <div className="w-px h-6 bg-slate-200 mx-1"></div>

            <button onClick={toggleCart} aria-label="Abrir carrinho" className="min-h-11 min-w-11 p-2.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-full transition-colors relative group">
              <ShoppingCart className="w-5 h-5 group-hover:scale-110 transition-transform" />
              {cartItemsCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white border-2 border-white shadow-sm">
                  {cartItemsCount > 9 ? '9+' : cartItemsCount}
                </span>
              )}
            </button>
          </div>
          
        </div>
      </div>

      </div>
      {/* 2. Navegação Secundária */}
      <div className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="hidden xl:flex xl:items-center justify-between py-3 gap-4">
            
            {/* Esquerda: Links Simples */}
            <div className="flex items-center gap-5">
              <Link href="/" className="whitespace-nowrap text-sm font-bold text-slate-900 hover:text-blue-600 transition-colors">
                Início
              </Link>
              <CategoryDropdown />
              <Link href="/lojas" className="whitespace-nowrap text-sm font-bold text-slate-600 hover:text-blue-600 transition-colors">
                Lojas
              </Link>
              <Link href="/ofertas" className="whitespace-nowrap text-sm font-bold text-orange-600 hover:text-orange-700 transition-colors">
                Ofertas
              </Link>
              <Link href="/buscar?categoria=combo" className="whitespace-nowrap text-sm font-bold text-violet-700 hover:text-violet-900 transition-colors">
                Combos
              </Link>
            </div>

            <nav className="flex items-center gap-5" aria-label="Mais formas de explorar">
              <Link href="/marketplace-de-materiais-pedagogicos" className="text-sm font-semibold text-slate-600 hover:text-blue-700">Marketplace</Link>
              <Link href="/encontrar-material" className="text-sm font-semibold text-slate-600 hover:text-blue-700">Por objetivo</Link><Link href="/videos" className="text-sm font-semibold text-slate-600 hover:text-blue-700">Vídeos</Link>
              <Link href="/calendario" className="text-sm font-semibold text-slate-600 hover:text-blue-700">Calendário escolar</Link>
              <Link href="/cadastro/produtor" className="rounded-lg bg-[#eef1e9] px-3 py-2 text-sm font-semibold text-[#355548] hover:bg-[#e3eada]">Quero vender</Link>
            </nav>
            
          </div>

          <div className="xl:hidden">
            <div className="relative flex min-h-12 items-center gap-1 border-b border-slate-100">
              <Link href="/" className="flex min-w-0 flex-1 items-center justify-center px-1 text-center text-[11px] font-extrabold text-slate-900">Início</Link>
              <div className="flex shrink-0 items-center justify-center"><CategoryDropdown /></div>
              <Link href="/lojas" className="flex min-w-0 flex-1 items-center justify-center px-1 text-center text-[11px] font-extrabold text-slate-600">Lojas</Link>
              <Link href="/ofertas" className="flex min-w-0 flex-1 items-center justify-center px-1 text-center text-[11px] font-extrabold text-orange-600">Ofertas</Link>
              <Link href="/buscar?categoria=combo" className="flex min-w-0 flex-1 items-center justify-center px-1 text-center text-[11px] font-extrabold text-violet-700">Combos</Link>
            </div>
            {mobileMenuOpen && (
              <div id="marketplace-mobile-menu" role="dialog" aria-label="Menu principal" className="fixed inset-x-0 top-0 z-[60] flex max-h-[100dvh] flex-col overflow-y-auto bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl">
                <div className="flex min-h-11 items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-sm font-bold text-slate-800">Menu principal</span>
                  <button type="button" onClick={() => { setMobileMenuOpen(false); mobileMenuButtonRef.current?.focus(); }} aria-label="Fechar menu" className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600"><X className="h-5 w-5" /></button>
                </div>
                <nav className="grid gap-1 py-3" aria-label="Links principais">
                  {[['/','Início'],['/marketplace-de-materiais-pedagogicos','Marketplace de materiais pedagógicos'],['/encontrar-material','Encontrar por objetivo'],['/comparar','Comparar materiais'],['/videos','Vídeos de professores'],['/lojas','Lojas'],['/ofertas','Ofertas'],['/buscar?categoria=combo','Combos'],['/materiais-gratis','Materiais gratuitos'],['/cadastro/produtor','Vender na Educalizando'],['/afiliados','Afiliados']].map(([href,label]) => <Link key={href} href={href} onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600">{label}</Link>)}
                </nav>
                <div className="border-t border-slate-100 pt-3">
                  <p className="px-3 pb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Categorias rápidas</p>
                  <div className="grid gap-1">{quickCategories.map((category) => <Link key={category.href} href={category.href} onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600">{category.label}</Link>)}</div>
                </div>
              </div>
            )}
     </div>
        </div>
      </div>
    </header></>
  );
}
