'use client';

import AffiliateSidebar from '@/components/dashboard/AffiliateSidebar';
import CreatorPWAInstallPrompt from '@/components/dashboard/CreatorPWAInstallPrompt';
import OnboardingTour from '@/components/dashboard/OnboardingTour';
import SaleToast from '@/components/dashboard/SaleToast';
import Sidebar from '@/components/dashboard/Sidebar';
import SystemBanners from '@/components/dashboard/SystemBanners';
import { resolveContextForRoute,resolveUserRoles,UserRoles } from '@/lib/role-service';
import { getCurrentCreatorStore } from '@/lib/store-service';
import { getCurrentUserSession,isRealSupabaseConfigured,supabase } from '@/lib/supabase';
import { isSuperAdminEmail } from '@/lib/superadmin';
import { Store } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import { usePathname,useRouter } from 'next/navigation';
import { useEffect,useState } from 'react';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [store, setStore] = useState<Store | null>(null);
  const [creatorEmail, setCreatorEmail] = useState('criador@educalizando.com.br');
  const [creatorName, setCreatorName] = useState('');
  const [activeContext, setActiveContext] = useState<'creator' | 'affiliate'>('creator');
  const [roles, setRoles] = useState<UserRoles | null>(null);
  const [pendingReferralCode, setPendingReferralCode] = useState<string | null>(null);

  useEffect(() => {
    async function verifyAuthAndLoadStore() {
      try {
        const session = await getCurrentUserSession();
        if (!session && isRealSupabaseConfigured()) {
          router.push('/login');
          return;
        }

        // Obter dados do usuário autenticado
        const { data: { user } } = await supabase.auth.getUser();

        if (!user) {
          if (isRealSupabaseConfigured()) {
            router.push('/login');
            return;
          }
        }

        if (user?.email) {
          setCreatorEmail(user.email);
        }

        const fullName = user?.user_metadata?.full_name || '';
        setCreatorName(fullName);
        const referralCode = typeof user?.user_metadata?.creator_referral_code === 'string'
          ? user.user_metadata.creator_referral_code : null;
        setPendingReferralCode(referralCode);

        if (user) {
          // Resolver papéis REAIS consultando o banco (identidade de negócio)
          const userRoles = await resolveUserRoles(user.id);
          setRoles(userRoles);

          // Determinar contexto visual pela ROTA + permissões de contexto (NÃO identidade)
          const context = resolveContextForRoute(pathname || '', userRoles);

          if (context === null) {
            // Sem permissão para o dashboard — redirecionar admin para /admin ou aluno para /cliente/dashboard
            router.replace(isSuperAdminEmail(user.email) ? '/admin' : '/cliente/dashboard');
            return;
          }

          // Se o contexto resolve como 'affiliate' mas a rota era /dashboard (sem /afiliacoes),
          // isso significa que é afiliado puro tentando /dashboard → redirecionar
          const isAffiliateRoute = pathname?.includes('/dashboard/afiliacoes');
          const isSharedRoute = pathname?.includes('/dashboard/conta'); // rotas permitidas para ambos os contextos
          if (!isAffiliateRoute && !isSharedRoute && context === 'affiliate') {
            router.replace('/dashboard/afiliacoes');
            return;
          }

          setActiveContext(context);

          // Carregar loja apenas se for criador e tiver uma loja real
          if (userRoles.isCreator && userRoles.store && userRoles.store.id) {
            setStore(userRoles.store);
          } else {
            // Fallback: tenta carregar via getCurrentCreatorStore (que agora não cria lojas phantom)
            const storeData = await getCurrentCreatorStore();
            if (storeData && storeData.id) {
              setStore(storeData);
            }
          }
        }
      } catch (err) {
        console.error('Erro ao verificar autenticação:', err);
      } finally {
        setCheckingAuth(false);
      }
    }
    verifyAuthAndLoadStore();
  }, []); // Executa apenas no mount para evitar loop de recarregamento

  useEffect(() => {
    if (!pendingReferralCode || !store?.id) return;
    fetch('/api/creator-referrals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referralCode: pendingReferralCode }),
    }).finally(() => setPendingReferralCode(null));
  }, [pendingReferralCode, store?.id]);

  // Reagir a mudanças de rota após a autenticação já ter carregado
  useEffect(() => {
    if (!roles || checkingAuth) return;

    const context = resolveContextForRoute(pathname || '', roles);

    if (context === null) {
      router.replace('/cliente/dashboard');
      return;
    }

    const isAffiliateRoute = pathname?.includes('/dashboard/afiliacoes');
    const isSharedRoute = pathname?.includes('/dashboard/conta');
    if (!isAffiliateRoute && !isSharedRoute && context === 'affiliate') {
      router.replace('/dashboard/afiliacoes');
      return;
    }

    if (activeContext !== context) {
      // This mirrors the route-derived context without changing authorization rules.
      setActiveContext(context);
    }
  }, [pathname, roles, checkingAuth, router, activeContext]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-900 font-sans">
        <div role="status" aria-live="polite" className="flex items-center gap-3 bg-white p-6 rounded-2xl shadow-lg border border-slate-200">
          <Loader2 className="w-6 h-6 text-blue-600 motion-safe:animate-spin" aria-hidden="true" />
          <span className="text-sm font-bold text-slate-700">Carregando seu painel…</span>
        </div>
      </div>
    );
  }

  const isAffiliateMode = activeContext === 'affiliate';

  return (
    <div className="min-h-screen lg:h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row font-sans relative lg:overflow-hidden">
      {/* Premium Background Elements */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[20%] -left-[10%] w-[50%] h-[50%] rounded-full bg-blue-400/10 blur-[120px]" />
        <div className="absolute top-[20%] -right-[10%] w-[50%] h-[50%] rounded-full bg-emerald-400/10 blur-[120px]" />
        <div className="absolute -bottom-[20%] left-[20%] w-[50%] h-[50%] rounded-full bg-purple-400/10 blur-[120px]" />
      </div>

      {/* Sidebar — bifurcada por contexto visual (NÃO por identidade) */}
      <div className="lg:w-64 shrink-0 lg:h-screen">
        {isAffiliateMode ? (
          <AffiliateSidebar
            userName={creatorName || creatorEmail}
            userEmail={creatorEmail}
            hasCreatorRole={roles?.isCreator || false}
          />
        ) : (
          <Sidebar
            store={store}
            storeId={store?.id}
            creatorName={store?.nome_loja || creatorName || 'Minha Loja'}
            creatorEmail={creatorEmail}
          />
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10 lg:overflow-y-auto lg:h-screen">
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <SystemBanners />
          {children}
        </main>
      </div>

      {/* Toast de Venda em Tempo Real (global, fora do scroll) */}
      {store?.id && !isAffiliateMode && <SaleToast storeId={store.id} />}

      {/* Exibido em qualquer área do criador até a conclusão explícita do tour. */}
      {store?.id && !isAffiliateMode && <OnboardingTour storageKey={`educalizando_tour360_${store.id}`} />}

      {/* A instalação é oferecida apenas a quem possui uma loja de criador. */}
      {store?.id && !isAffiliateMode && <CreatorPWAInstallPrompt />}
    </div>
  );
}
