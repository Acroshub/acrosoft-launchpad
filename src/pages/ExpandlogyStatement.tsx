// /expandlogy/:token — estado de cuenta público de SOLO LECTURA: horas, proyectos, total y botón de pago
// de la tabla que el superadmin eligió mostrar.
// Los datos salen de la función get_work_statement, que solo responde al token del link. Nace con noindex.
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileX, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkSummary, WorkTable } from "@/components/expandlogy/WorkStatement";
import { addNoindex } from "@/lib/noindex";
import { supabasePublic } from "@/lib/supabase";
import { normalizePaymentUrl, summarizeWork, type WorkLine, type WorkRate } from "@/lib/workStatement";

interface Statement { name: string; payment_url: string | null; entries: WorkLine[]; rates: WorkRate[] }

const ExpandlogyStatement = () => {
  const { token = "" } = useParams();
  useEffect(() => {
    document.title = "Expandlogy | Estado de cuenta";
    return addNoindex();
  }, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["work_statement", token],
    queryFn: async () => {
      const { data, error } = await supabasePublic.rpc("get_work_statement", { p_token: token });
      if (error) throw error;
      return (data ?? null) as Statement | null;
    },
  });

  if (isLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 size={24} className="animate-spin text-muted-foreground" /></div>;
  }
  if (isError || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6 text-center">
        <div>
          <FileX size={28} className="mx-auto mb-3 text-muted-foreground" />
          <h1 className="text-sm font-semibold">{isError ? "No pudimos abrir el estado de cuenta" : "Este link no está disponible"}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {isError ? "Revisa tu conexión e inténtalo de nuevo." : "Pide el link actualizado a quien te lo compartió."}
          </p>
          {isError && <Button size="sm" className="mt-4" onClick={() => refetch()}>Reintentar</Button>}
        </div>
      </div>
    );
  }

  const { total } = summarizeWork(data.entries, data.rates);
  const payUrl = data.payment_url ? normalizePaymentUrl(data.payment_url) : null;

  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
        <header className="mb-6 sm:mb-8">
          <p className="text-sm font-medium text-muted-foreground">Expandlogy</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance] [overflow-wrap:anywhere]">{data.name}</h1>
        </header>
        <div className="grid gap-4 lg:gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <WorkSummary entries={data.entries} rates={data.rates} className="lg:order-2 lg:sticky lg:top-6" action={payUrl && total > 0 && (
            <Button asChild size="lg" className="w-full gap-1.5">
              <a href={payUrl} target="_blank" rel="noopener noreferrer">Pagar <ArrowUpRight size={16} /></a>
            </Button>
          )} />
          <section className="rounded-2xl border bg-card overflow-hidden pb-2">
            <h2 className="px-5 h-14 border-b flex items-center gap-2 text-sm font-semibold">
              Trabajos <span className="font-normal text-muted-foreground tabular-nums">{data.entries.length}</span>
            </h2>
            {data.entries.length > 0
              ? <WorkTable entries={data.entries} rates={data.rates} />
              : <p className="px-5 py-12 text-center text-sm text-muted-foreground">Aún no hay trabajos</p>}
          </section>
        </div>
      </main>
    </div>
  );
};

export default ExpandlogyStatement;
