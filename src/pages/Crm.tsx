import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard, CalendarDays, Users, LogOut, ClipboardList,
  Settings, DollarSign, ShieldOff, Loader2,
  PlayCircle, GraduationCap, Menu, X, Briefcase, Eye,
  Workflow, ListTodo, Calculator, MessagesSquare, Megaphone, Images, Timer,
} from "lucide-react";
import AcrosoftLogo from "@/components/shared/AcrosoftLogo";
import { useCurrentUser, signOut, useStaffPermissions, useIsMainAdmin, useIsAgencyAdmin } from "@/hooks/useAuth";
import { useAccount } from "@/hooks/accountContext";
import { useFinanceAccess } from "@/hooks/useFinanceAccess";
import { useIsCoAdmin } from "@/hooks/useIsCoAdmin";
import { usePushSubscriptionSync } from "@/hooks/usePushNotifications";
import { AccountProvider } from "@/hooks/AccountProvider";
import { clearViewAs } from "@/lib/viewAsStaff";
import AccountSwitcher from "@/components/crm/AccountSwitcher";
import CrmOverview from "@/components/crm/CrmOverview";
import CrmRentabilidad from "@/components/crm/CrmRentabilidad";
import CrmAdAccounts from "@/components/crm/CrmAdAccounts";
import CrmVisualAds from "@/components/crm/CrmVisualAds";
import CrmExpandlogy from "@/components/crm/CrmExpandlogy";
import ExpandlogyLocked from "@/components/crm/ExpandlogyLocked";
import CrmCalendar from "@/components/crm/CrmCalendar";
import CrmForms from "@/components/crm/CrmForms";
import CrmTareas from "@/components/crm/CrmTareas";
import CrmContacts from "@/components/crm/CrmContacts";
import CrmSettings, { type SettingsTabId } from "@/components/crm/CrmSettings";
import { OPEN_SETTINGS_EVENT } from "@/lib/crmNav";
import CrmVentas from "@/components/crm/CrmVentas";
import CrmAgentIA from "@/components/crm/CrmAgentIA";
import CrmAutomations from "@/components/crm/automations/CrmAutomations";
import CrmServices from "@/components/crm/CrmServices";
import { useBusinessProfile, useMyClientAccount, useMyAccessBlocked, useAiPendingSales } from "@/hooks/useCrmData";

export type View = "overview" | "mi_cuenta" | "business" | "servicios" | "calendar" | "forms" | "contacts" | "ventas" | "settings" | "agente_ia" | "comunicaciones" | "tareas" | "rentabilidad" | "ad_accounts" | "visual_ads" | "expandlogy";

type NavItem = { id: View; label: string; icon: React.ElementType; adminOnly?: boolean; agencyOnly?: boolean };

// Vistas accesibles solo desde el menú de cuenta (foto + correo), no desde el sidebar principal.
const ACCOUNT_MENU_VIEW_META: Partial<Record<View, { label: string; icon: React.ElementType }>> = {
  mi_cuenta: { label: "Ajustes", icon: Settings },
  business:  { label: "Ajustes", icon: Settings },
  settings:  { label: "Ajustes", icon: Settings },
};

// Secciones del menú, en orden. La primera no lleva título.
const NAV_SECTIONS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { id: "overview",       label: "Inicio",           icon: LayoutDashboard },
      { id: "tareas",         label: "Tareas",           icon: ListTodo,       adminOnly: true },
    ],
  },
  {
    title: "Clientes",
    items: [
      { id: "contacts",       label: "Contactos",        icon: Users },
      { id: "calendar",       label: "Calendarios",      icon: CalendarDays },
      { id: "forms",          label: "Formularios",      icon: ClipboardList },
    ],
  },
  {
    title: "Mensajería",
    items: [
      // Antes «WhatsApp IA»: ahora junta por persona WhatsApp, SMS y correos. El id no cambia (vista guardada).
      { id: "agente_ia",      label: "Comunicaciones",   icon: MessagesSquare, adminOnly: true },
      // También dentro de subcuentas. El id sigue siendo "comunicaciones" para no romper la vista guardada ni los permisos.
      { id: "comunicaciones", label: "Automatizaciones", icon: Workflow,       agencyOnly: true },
    ],
  },
  {
    title: "Publicidad",
    items: [
      { id: "ad_accounts",    label: "Ad Accounts",      icon: Megaphone,      adminOnly: true },
      { id: "visual_ads",     label: "Visual Ads",       icon: Images,         adminOnly: true },
    ],
  },
  {
    title: "Finanzas",
    items: [
      { id: "servicios",      label: "Servicios",        icon: Briefcase,      adminOnly: true },
      { id: "ventas",         label: "Ventas",           icon: DollarSign,     adminOnly: true },
      { id: "rentabilidad",   label: "Rentabilidad",     icon: Calculator,     adminOnly: true },
      { id: "expandlogy",     label: "Expandlogy",       icon: Timer,          adminOnly: true },
    ],
  },
];

const navItems = NAV_SECTIONS.flatMap(s => s.items);

const CrmApp = () => {
  const navigate = useNavigate();
  const { user } = useCurrentUser();
  usePushSubscriptionSync();
  const { isStaff, navItems: allowedNavItems, can } = useStaffPermissions();
  const { data: businessProfile } = useBusinessProfile();
  const { data: myClientAccount, isLoading: accountLoading } = useMyClientAccount();
  const { data: accessBlocked, isLoading: accessLoading } = useMyAccessBlocked();
  const isBranded    = businessProfile?.theme === "branded";
  const brandLogo    = isBranded ? (businessProfile?.logo_url ?? null) : null;
  const brandPrimary = isBranded ? (businessProfile?.color_primary ?? null) : null;

  const VALID_VIEWS: View[] = ["overview","mi_cuenta","business","servicios","calendar","forms","contacts","ventas","settings","agente_ia","comunicaciones","tareas","rentabilidad","ad_accounts","visual_ads","expandlogy"];
  const [view, setViewRaw]                         = useState<View>(() => {
    const saved = localStorage.getItem("crm_view") as View | null;
    return saved && VALID_VIEWS.includes(saved) ? saved : "overview";
  });
  const [pendingContactId, setPendingContactId]   = useState<string | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen]             = useState(false);

  const setView = (v: View) => {
    localStorage.setItem("crm_view", v);
    setViewRaw(v);
  };

  const navigateTo = (v: View) => {
    setView(v);
    if (v !== "contacts") setPendingContactId(undefined);
  };

  // Pestaña de Ajustes pedida desde otra sección (openSettingsTab en src/lib/crmNav.ts).
  const [settingsTab, setSettingsTab] = useState<SettingsTabId | undefined>();
  useEffect(() => {
    const onOpen = (e: Event) => {
      setSettingsTab((e as CustomEvent<SettingsTabId>).detail);
      setView("settings");
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, onOpen);
  }, []);

  const handleNavigateToContact = (contactId: string) => {
    setView("contacts");
    setPendingContactId(contactId);
  };

  const accountCtx       = useAccount();
  const effectiveIsAdmin = useIsMainAdmin() && !isStaff;
  // El superadmin, o su staff con la sección visible
  const finance          = useFinanceAccess();
  const isCoAdmin        = useIsCoAdmin();
  // Superadmin en su cuenta o dentro de una subcuenta (Comunicaciones / Automatizaciones)
  const isAgencyAdmin    = useIsAgencyAdmin() && !isStaff;
  // Quien inició sesión es el cliente (para el bloqueo por suspensión)
  const isOwnSaasLogin   = user?.user_metadata?.account_type === "saas_client";
  // La cuenta abierta es una subcuenta (para lo que se muestra dentro de ella)
  const isSaasClient     = accountCtx?.account.isSubaccount ?? false;


  const { data: pendingAiSales = [] } = useAiPendingSales();
  const pendingPaymentsBadge = pendingAiSales.length;

  if ((isOwnSaasLogin && accountLoading) || accessLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 size={24} className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Servicio suspendido: bloquea al cliente y también a su staff. accessBlocked viene de la BD; la
  // segunda condición es el chequeo anterior, que se conserva por si la consulta nueva fallara.
  if (accessBlocked || (isOwnSaasLogin && myClientAccount?.status === "disabled")) {
    return (
      <div className="min-h-screen bg-secondary/20 flex items-center justify-center p-4">
        <div className="w-full max-w-sm text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto">
            <ShieldOff size={28} className="text-destructive" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold">Cuenta pausada</h1>
            <p className="text-sm text-muted-foreground">
              El servicio de esta cuenta está pausado, por lo que el acceso al CRM no está disponible.
              Contacta a Acros Software para reactivarlo.
            </p>
          </div>
          <button
            onClick={() => signOut().then(() => navigate("/login"))}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const viewingAs = accountCtx?.viewingAs;

  const handleSignOut = async () => {
    if (user) clearViewAs(user.id);
    await signOut();
    navigate("/login");
  };

  const handleNavClick = (id: View) => {
    setSettingsTab(undefined);
    setView(id);
    setSidebarOpen(false);
  };

  const renderView = () => {
    switch (view) {
      case "overview":  return can("dashboard", "read")
        ? <CrmOverview onNavigate={navigateTo} onOpenContact={handleNavigateToContact} isSuperAdmin={effectiveIsAdmin} />
        : <p className="text-sm text-muted-foreground">Elige una sección en el menú.</p>;
      // Mi Cuenta y Mi Negocio viven dentro de Ajustes; estas vistas solo abren su pestaña.
      case "mi_cuenta": return <CrmSettings key={view} initialTab="cuenta" isSuperAdmin={effectiveIsAdmin} isSaasClient={isSaasClient} />;
      case "business":  return <CrmSettings key={view} initialTab="negocio" isSuperAdmin={effectiveIsAdmin} isSaasClient={isSaasClient} />;
      // Solo el superadmin. Si otra cuenta tenía guardada esta vista, cae en Inicio.
      case "servicios": return effectiveIsAdmin ? <CrmServices /> : <CrmOverview onNavigate={navigateTo} />;
      case "calendar":  return can("calendarios","read")    ? <CrmCalendar onNavigateToContact={handleNavigateToContact} />  : null;
      case "forms":     return can("formularios","read")    ? <CrmForms />     : null;
      // Solo el superadmin en su cuenta principal (no en subcuentas)
      case "tareas":    return effectiveIsAdmin ? <CrmTareas /> : <CrmOverview onNavigate={navigateTo} />;
      case "contacts":  return can("contactos","read")      ? <CrmContacts isSuperAdmin={effectiveIsAdmin} initialContactId={pendingContactId} /> : null;
      case "ventas":    return finance.ventas ? <CrmVentas /> : <CrmOverview onNavigate={navigateTo} />;
      case "rentabilidad": return finance.rentabilidad ? <CrmRentabilidad onNavigate={finance.ventas ? navigateTo : undefined} /> : <CrmOverview onNavigate={navigateTo} />;
      case "ad_accounts": return effectiveIsAdmin ? <CrmAdAccounts /> : <CrmOverview onNavigate={navigateTo} />;
      case "visual_ads": return effectiveIsAdmin ? <CrmVisualAds /> : <CrmOverview onNavigate={navigateTo} />;
      case "expandlogy": return isCoAdmin ? <ExpandlogyLocked /> : finance.expandlogy ? <CrmExpandlogy /> : <CrmOverview onNavigate={navigateTo} />;
      case "settings":  return <CrmSettings key={`${view}:${settingsTab ?? ""}`} initialTab={settingsTab} isSuperAdmin={effectiveIsAdmin} isSaasClient={isSaasClient} />;
      case "agente_ia": return effectiveIsAdmin
        ? <CrmAgentIA isSuperAdmin isSaasClient={isSaasClient} />
        : <CrmOverview onNavigate={navigateTo} />;
      case "comunicaciones": return isAgencyAdmin ? <CrmAutomations /> : <CrmOverview onNavigate={navigateTo} />;
    }
  };

  // Opciones que esta persona puede ver, por sección; las secciones vacías no se dibujan
  const visibleSections = NAV_SECTIONS
    .map(s => ({ ...s, items: s.items.filter(n => allowedNavItems.has(n.id) && (!n.adminOnly || effectiveIsAdmin || !!finance[n.id as keyof typeof finance]) && (!n.agencyOnly || isAgencyAdmin)) }))
    .filter(s => s.items.length > 0);

  // Mi Cuenta y Mi Negocio son pestañas de Ajustes
  const inSettings = view === "settings" || view === "mi_cuenta" || view === "business";

  // Función y no componente: como componente se volvía a montar en cada render y
  // cerraba el selector de cuentas mientras se escribía en el buscador.
  const renderSidebar = (showClose = false) => (
    <div className="flex flex-col h-full">

      {/* Logo */}
      <div className="px-5 pb-4 shrink-0 flex items-center justify-between" style={{ paddingTop: "max(1.25rem, env(safe-area-inset-top))" }}>
        {brandLogo ? (
          <img src={brandLogo} alt="Logo" className="h-8 max-w-[140px] object-contain" />
        ) : (
          <AcrosoftLogo size="sm" />
        )}
        {showClose && (
          <button onClick={() => setSidebarOpen(false)} className="p-1.5 rounded-xl hover:bg-secondary transition-colors text-muted-foreground">
            <X size={16} />
          </button>
        )}
      </div>

      <AccountSwitcher />

      {/* Nav */}
      <nav className="flex-1 px-3 pb-2 overflow-y-auto">
        {visibleSections.map(({ title, items }) => (
          <div key={title ?? "general"}>
            {title && (
              <p className="px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60">{title}</p>
            )}
            <div className="space-y-0.5">
              {items.map(item => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    style={active && brandPrimary ? { backgroundColor: `${brandPrimary}18`, color: brandPrimary, borderLeftColor: brandPrimary } : {}}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 lg:py-1.5 rounded-xl text-sm font-medium transition-all group relative ${
                      active
                        ? brandPrimary
                          ? "border-l-2"
                          : "bg-primary/8 text-primary border-l-2 border-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary/80"
                    }`}
                  >
                    <Icon size={15} className={`shrink-0 transition-transform ${active ? "" : "group-hover:scale-110"}`} />
                    <span className="flex-1 text-left truncate">{item.label}</span>
                    {item.id === "agente_ia" && pendingPaymentsBadge > 0 && (
                      <span className="w-2 h-2 rounded-full shrink-0 animate-pulse bg-amber-500" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Ajustes y salida */}
      <div className="px-3 pt-2 border-t shrink-0 space-y-0.5" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <button
          onClick={() => handleNavClick("settings")}
          style={inSettings && brandPrimary ? { backgroundColor: `${brandPrimary}18`, color: brandPrimary, borderLeftColor: brandPrimary } : {}}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
            inSettings
              ? brandPrimary
                ? "border-l-2"
                : "bg-primary/8 text-primary border-l-2 border-primary"
              : "text-muted-foreground hover:text-foreground hover:bg-secondary/80"
          }`}
        >
          <Settings size={15} className="shrink-0" />
          <span className="flex-1 text-left truncate">Ajustes</span>
        </button>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/5 transition-colors"
        >
          <LogOut size={15} className="shrink-0" />
          <span className="flex-1 text-left truncate">Cerrar sesión</span>
        </button>
      </div>
    </div>
  );

  const currentLabel = navItems.find(n => n.id === view)?.label ?? ACCOUNT_MENU_VIEW_META[view]?.label ?? "";
  const CurrentIcon  = navItems.find(n => n.id === view)?.icon ?? ACCOUNT_MENU_VIEW_META[view]?.icon ?? LayoutDashboard;

  return (
    <div className="flex flex-col h-screen bg-background overflow-hidden">

      {viewingAs && (
        <div role="status" className="shrink-0 flex items-center justify-center gap-3 px-4 pb-2 bg-amber-400 text-amber-950" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
          <Eye size={15} className="shrink-0" />
          <p className="text-sm min-w-0 truncate">Estás viendo como {viewingAs.coAdmin ? "co-admin" : "staff"}: <span className="font-semibold">{viewingAs.name}</span></p>
          <button onClick={accountCtx!.exitViewAs} className="shrink-0 rounded-lg bg-amber-950 text-amber-50 text-xs font-semibold px-3 py-1">
            Salir
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">

      {/* ── Desktop sidebar ── */}
      <aside className="hidden lg:flex w-52 xl:w-56 flex-col border-r bg-card shrink-0">
        {renderSidebar()}
      </aside>

      {/* ── Mobile sidebar overlay ── */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 w-64 h-full bg-card border-r flex flex-col shadow-2xl animate-slide-right">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      {/* ── Main ── */}
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Mobile top bar */}
        <div className="lg:hidden flex items-center gap-3 px-4 pb-3 border-b bg-card shrink-0" style={{ paddingTop: viewingAs ? "0.75rem" : "max(0.75rem, env(safe-area-inset-top))" }}>
          <button
            onClick={() => setSidebarOpen(true)}
            className="w-9 h-9 rounded-xl hover:bg-secondary transition-colors flex items-center justify-center text-muted-foreground"
          >
            <Menu size={18} />
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <CurrentIcon size={15} className="text-muted-foreground shrink-0" />
            <span className="text-sm font-semibold truncate">{currentLabel}</span>
          </div>
        </div>

        {/* Content */}
        {view === "agente_ia" && effectiveIsAdmin ? (
          <div className="flex-1 overflow-hidden flex flex-col">
            {renderView()}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 pt-8 pb-6 sm:px-6 sm:pt-10 sm:pb-8 max-w-6xl w-full mx-auto">
            {renderView()}
          </div>
        )}
      </main>
      </div>
    </div>
  );
};

const Crm = () => (
  <AccountProvider>
    <CrmApp />
  </AccountProvider>
);

export default Crm;
