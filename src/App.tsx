import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import ProtectedRoute from "./components/shared/ProtectedRoute.tsx";

// Rutas del camino crítico: se cargan con el bundle de entrada.
import Index from "./pages/Index.tsx";
import Login from "./pages/Login.tsx";
import FormPage from "./pages/FormPage.tsx";
import BookingPage from "./pages/BookingPage.tsx";
import NotFound from "./pages/NotFound.tsx";

// Todo lo demás baja bajo demanda. El CRM arrastra consigo recharts, @dnd-kit,
// tus-js-client, papaparse y emoji-mart, que solo se usan dentro de components/crm.
const Crm = lazy(() => import("./pages/Crm.tsx"));
const CrmSetup = lazy(() => import("./pages/CrmSetup.tsx"));
const TerminosPoliticas = lazy(() => import("./pages/TerminosPoliticas.tsx"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy.tsx"));
const TermsAndConditions = lazy(() => import("./pages/TermsAndConditions.tsx"));
const SmsReminders = lazy(() => import("./pages/SmsReminders.tsx"));
const GoogleCalendarCallback = lazy(() => import("./pages/GoogleCalendarCallback.tsx"));
const CourseAccess = lazy(() => import("./pages/CourseAccess.tsx"));
const CoursePlayer = lazy(() => import("./pages/CoursePlayer.tsx"));
const WebsitesCatalog = lazy(() => import("./pages/websites/WebsitesCatalog.tsx"));
const WebsiteViewer = lazy(() => import("./pages/websites/WebsiteViewer.tsx"));
const Toefl = lazy(() => import("./pages/Toefl.tsx"));
const TyToefl = lazy(() => import("./pages/TyToefl.tsx"));
const ToeflPlataforma = lazy(() => import("./pages/ToeflPlataforma.tsx"));
const PrimerosAuxiliosBebeApp = lazy(() => import("./pages/PrimerosAuxiliosBebeApp.tsx"));
const AuxiliosLp = lazy(() => import("./pages/AuxiliosLp.tsx"));
const AuxiliosTy = lazy(() => import("./pages/AuxiliosTy.tsx"));
const PiscinasLp = lazy(() => import("./pages/PiscinasLp.tsx"));
const PiscinasLp2 = lazy(() => import("./pages/PiscinasLp2.tsx"));
const PiscinasLp3 = lazy(() => import("./pages/PiscinasLp3.tsx"));
const PiscinasLp4 = lazy(() => import("./pages/PiscinasLp4.tsx"));
const PiscinasUp1 = lazy(() => import("./pages/PiscinasUp1.tsx"));
const PiscinasUp2 = lazy(() => import("./pages/PiscinasUp2.tsx"));
const PiscinasTy = lazy(() => import("./pages/PiscinasTy.tsx"));
const EstimadosLp = lazy(() => import("./pages/EstimadosLp.tsx"));
const EstimadosTy = lazy(() => import("./pages/EstimadosTy.tsx"));
const EstimadosGracias = lazy(() => import("./pages/EstimadosGracias.tsx"));
const ConsultoriaMktTree = lazy(() => import("./pages/ConsultoriaMktTree.tsx"));
const WebsiteHvac = lazy(() => import("./pages/WebsiteHvac.tsx"));
const WebsiteTreeSplit = lazy(() => import("./pages/WebsiteTreeSplit.tsx"));
const WebsiteTreeGame = lazy(() => import("./pages/WebsiteTreeGame.tsx"));
const MarketingTreeSplit = lazy(() => import("./pages/MarketingTreeSplit.tsx"));
const OnboardingAcros = lazy(() => import("./pages/OnboardingAcros.tsx"));
const OnboardingDoc = lazy(() => import("./pages/OnboardingDoc.tsx"));
const CalendarPublicView = lazy(() => import("./pages/CalendarPublicView.tsx"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
});

/** Mismo tratamiento visual que ProtectedRoute, para que no haya salto de layout. */
const RouteFallback = () => (
  <div className="h-screen flex items-center justify-center bg-background">
    <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            {/* Public routes */}
            <Route path="/"              element={<Index />} />
            <Route path="/login"         element={<Login />} />
            <Route path="/f/:formId"     element={<FormPage />} />
            <Route path="/book/:calendarId" element={<BookingPage />} />
            {/* Vista de SOLO LECTURA de un calendario: link secreto que se activa en Configuración › Enlace & Embed */}
            <Route path="/calendario/:token" element={<CalendarPublicView />} />
            <Route path="/terminos_y_politicas_de_privacidad" element={<TerminosPoliticas />} />
            <Route path="/privacy" element={<TerminosPoliticas />} />
            <Route path="/terms"   element={<TerminosPoliticas />} />
            {/* Páginas legales en inglés (Twilio / SMS): Privacy Policy y Terms and Conditions con el programa de SMS. */}
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
            <Route path="/sms-reminders" element={<SmsReminders />} />
            <Route path="/oauth/google-calendar" element={<GoogleCalendarCallback />} />
            <Route path="/toefl" element={<Toefl />} />
            <Route path="/toefl-ty" element={<TyToefl />} />
            {/* Bono 1 del ebook TOEFL: webapp con contraseña compartida; maneja sus propias sub-rutas */}
            <Route path="/toefl-plataforma/*" element={<ToeflPlataforma />} />
            <Route path="/primeros-auxilios-bebe-app/*" element={<PrimerosAuxiliosBebeApp />} />
            <Route path="/auxilios-lp" element={<AuxiliosLp />} />
            <Route path="/auxilios-ty" element={<AuxiliosTy />} />
            {/* Embudo «Kit Llena tu Calendario de Piscinas»: landing, upsell 1 (campaña), upsell 2 (gestión) y thank-you con la descarga */}
            <Route path="/piscinas-lp" element={<PiscinasLp />} />
            <Route path="/piscinas-lp2" element={<PiscinasLp2 />} />
            <Route path="/piscinas-lp3" element={<PiscinasLp3 />} />
            <Route path="/piscinas-lp4" element={<PiscinasLp4 />} />
            <Route path="/piscinas-up1" element={<PiscinasUp1 />} />
            <Route path="/piscinas-up2" element={<PiscinasUp2 />} />
            <Route path="/piscinas-ty" element={<PiscinasTy />} />
            {/* Landing «+50 Anuncios Virales - Mega Pack para Negocios de Tree Services» (nace con noindex) y su página post-compra: regalo de llamada de consultoría + descarga */}
            <Route path="/estimados-lp" element={<EstimadosLp />} />
            <Route path="/estimados-ty" element={<EstimadosTy />} />
            {/* Página FINAL del embudo (tras agendar la llamada): barra al 100 % con confeti, cómo descargar el kit, resumen de la cita, ayuda. Aquí sale el evento Lead. */}
            <Route path="/estimados-gracias" element={<EstimadosGracias />} />
            {/* Landing de agendamiento «Consultoría de marketing gratis para Tree Services»: VSL + el mismo calendario de /estimados-ty (nace con noindex) */}
            <Route path="/consultoria-mkt-tree" element={<ConsultoriaMktTree />} />
            <Route path="/website-hvac" element={<WebsiteHvac />} />
            <Route path="/website-tree" element={<WebsiteTreeSplit />} />
            <Route path="/website-tree-game" element={<WebsiteTreeGame />} />
            {/* Landing «Anuncios en Facebook y Google para Tree Service · 1 mes gratis»: split test 50/50 una pantalla vs. 3 pantallas, mismo formulario (nace con noindex) */}
            <Route path="/marketing-tree" element={<MarketingTreeSplit />} />
            {/* Onboarding de clientes nuevos: formulario del CRM (slug onboarding-acros) en pestañas; crea el contacto con la etiqueta onboarding-acros (nace con noindex) */}
            <Route path="/onboarding-acros" element={<OnboardingAcros />} />
            {/* Copia editable del onboarding de un cliente («Onboarding para Google Ads»): link público desde la cita del calendario (nace con noindex) */}
            <Route path="/onboarding-google/:token" element={<OnboardingDoc />} />

            {/* Client invitation setup — public (session comes from invite link) */}
            <Route path="/crm-setup" element={<CrmSetup />} />

            {/* Protected routes */}
            <Route path="/crm" element={<ProtectedRoute><Crm /></ProtectedRoute>} />

            {/* Curso — gate de acceso y player (públicos, sin auth Supabase) */}
            <Route path="/curso/:tenantSlug/:courseSlug"      element={<CourseAccess />} />
            <Route path="/curso/:tenantSlug/:courseSlug/ver"  element={<CoursePlayer />} />

            {/* Public websites portfolio */}
            <Route path="/websites" element={<WebsitesCatalog />} />
            <Route path="/websites/:slug" element={<WebsiteViewer />} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
