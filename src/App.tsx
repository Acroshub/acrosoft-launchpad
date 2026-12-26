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
const WebsitesCatalog = lazy(() => import("./pages/websites/WebsitesCatalog.tsx"));
const WebsiteViewer = lazy(() => import("./pages/websites/WebsiteViewer.tsx"));
const ToeflPlataforma = lazy(() => import("./pages/ToeflPlataforma.tsx"));
const PrimerosAuxiliosBebeApp = lazy(() => import("./pages/PrimerosAuxiliosBebeApp.tsx"));
const SoporteCompra = lazy(() => import("./pages/SoporteCompra.tsx"));
const ConsultoriaMktTree = lazy(() => import("./pages/ConsultoriaMktTree.tsx"));
const WebsiteHvac = lazy(() => import("./pages/WebsiteHvac.tsx"));
const WebsiteTreeSplit = lazy(() => import("./pages/WebsiteTreeSplit.tsx"));
const WebsiteTreeGame = lazy(() => import("./pages/WebsiteTreeGame.tsx"));
const MarketingTreeSplit = lazy(() => import("./pages/MarketingTreeSplit.tsx"));
const MarketingTermiteSplit = lazy(() => import("./pages/MarketingTermiteSplit.tsx"));
const MarketingHvacSplit = lazy(() => import("./pages/MarketingHvacSplit.tsx"));
const MarketingCarpentrySplit = lazy(() => import("./pages/MarketingCarpentrySplit.tsx"));
const OnboardingAcros = lazy(() => import("./pages/OnboardingAcros.tsx"));
const Tarjeta = lazy(() => import("./pages/Tarjeta.tsx"));
const OnboardingDoc = lazy(() => import("./pages/OnboardingDoc.tsx"));
const ExpandlogyStatement = lazy(() => import("./pages/ExpandlogyStatement.tsx"));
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
            {/* Versión corta del mismo link: /c/<código de 8 caracteres> */}
            <Route path="/c/:code" element={<CalendarPublicView />} />
            <Route path="/terminos_y_politicas_de_privacidad" element={<TerminosPoliticas />} />
            <Route path="/privacy" element={<TerminosPoliticas />} />
            <Route path="/terms"   element={<TerminosPoliticas />} />
            {/* Páginas legales en inglés (Twilio / SMS): Privacy Policy y Terms and Conditions con el programa de SMS. */}
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
            <Route path="/sms-reminders" element={<SmsReminders />} />
            <Route path="/oauth/google-calendar" element={<GoogleCalendarCallback />} />
            {/* Antiguas páginas de venta y de descarga: llevan a soporte para quien ya compró */}
            {["/toefl", "/toefl-ty", "/auxilios-lp", "/auxilios-ty", "/piscinas-lp", "/piscinas-lp2", "/piscinas-lp3", "/piscinas-lp4", "/piscinas-up1", "/piscinas-up2", "/piscinas-ty", "/estimados-lp", "/estimados-ty", "/estimados-gracias", "/frances", "/ty-frances"].map((path) => (
              <Route key={path} path={path} element={<SoporteCompra />} />
            ))}
            {/* Bono 1 del ebook TOEFL: webapp con contraseña compartida; maneja sus propias sub-rutas */}
            <Route path="/toefl-plataforma/*" element={<ToeflPlataforma />} />
            <Route path="/primeros-auxilios-bebe-app/*" element={<PrimerosAuxiliosBebeApp />} />
            {/* Landing de agendamiento «Consultoría de marketing gratis para Tree Services»: VSL + el mismo calendario de /estimados-ty (nace con noindex) */}
            <Route path="/consultoria-mkt-tree" element={<ConsultoriaMktTree />} />
            <Route path="/website-hvac" element={<WebsiteHvac />} />
            <Route path="/website-tree" element={<WebsiteTreeSplit />} />
            <Route path="/website-tree-game" element={<WebsiteTreeGame />} />
            {/* Landing «Anuncios en Facebook y Google para Tree Service · 1 mes gratis»: split test 50/50 una pantalla vs. 3 pantallas, mismo formulario (nace con noindex) */}
            <Route path="/marketing-tree" element={<MarketingTreeSplit />} />
            {/* Copia de /marketing-tree para negocios de termite tenting: mismo split test y mismo formulario, backend y etiquetas propios (nace con noindex) */}
            <Route path="/marketing-termite" element={<MarketingTermiteSplit />} />
            {/* Copia de /marketing-tree para negocios de HVAC (aire acondicionado y calefacción): mismo split test y mismo formulario, backend y etiquetas propios (nace con noindex) */}
            <Route path="/marketing-hvac" element={<MarketingHvacSplit />} />
            {/* Copia de /marketing-tree para negocios de finish carpentry (escaleras, pisos, muebles): mismo split test y formulario, backend y etiquetas propios (nace con noindex) */}
            <Route path="/carpentry" element={<MarketingCarpentrySplit />} />
            {/* Onboarding de clientes nuevos: formulario del CRM (slug onboarding-acros) en pestañas; crea el contacto con la etiqueta onboarding-acros (nace con noindex) */}
            <Route path="/onboarding-acros" element={<OnboardingAcros />} />
            {/* Método de pago para anuncios: el cliente deja su tarjeta (se cifra; no es una compra). Se ve en la ficha del contacto. */}
            <Route path="/tarjeta" element={<Tarjeta />} />
            {/* Copia editable del onboarding de un cliente («Onboarding para Google Ads»): link público desde la cita del calendario (nace con noindex) */}
            <Route path="/onboarding-google/:token" element={<OnboardingDoc />} />

            {/* Estado de cuenta de Expandlogy: link público de solo lectura con botón de pago (se activa en CRM › Expandlogy › Compartir; nace con noindex) */}
            <Route path="/expandlogy/:token" element={<ExpandlogyStatement />} />

            {/* Client invitation setup — public (session comes from invite link) */}
            <Route path="/crm-setup" element={<CrmSetup />} />

            {/* Protected routes */}
            <Route path="/crm" element={<ProtectedRoute><Crm /></ProtectedRoute>} />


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
