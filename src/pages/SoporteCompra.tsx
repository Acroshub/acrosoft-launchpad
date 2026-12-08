import { useEffect } from "react";
import { addNoindex } from "@/lib/noindex";
import { SOPORTE_COMPRAS_WHATSAPP_LABEL, soporteComprasUrl } from "@/lib/soporteCompras";

/** Reemplaza a las antiguas páginas de venta y de descarga: ya no se vende en línea, pero quien compró puede pedir ayuda. */
const SoporteCompra = () => {
  useEffect(() => addNoindex(), []);

  return (
    <main className="min-h-screen flex items-center justify-center bg-background text-foreground px-6 py-16">
      <div className="max-w-md text-center space-y-5">
        <h1 className="text-2xl font-black tracking-tight">¿Necesitas recuperar tu compra?</h1>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Este producto ya no está a la venta en esta página. Si ya lo compraste y necesitas tu descarga o tu contraseña,
          escríbenos por WhatsApp con el correo que usaste al comprar.
        </p>
        <a
          href={soporteComprasUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          Escribir a soporte por WhatsApp
        </a>
        <p className="text-xs text-muted-foreground">{SOPORTE_COMPRAS_WHATSAPP_LABEL}</p>
      </div>
    </main>
  );
};

export default SoporteCompra;
