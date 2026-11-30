// CSS EXTRA de la versión de 3 pantallas de /marketing-tree (clases `mts-`). Se inyecta DESPUÉS de MT_CSS y usa su misma unidad `--u`, así cada
// pantalla cabe sin scroll. En vertical las dos listas van una debajo de la otra; en horizontal, lado a lado.

export const MTS_CSS = `
.mts-top{position:fixed;left:0;right:0;top:0;height:5px;background:#E8EAED;z-index:30}
.mts-top i{display:block;height:100%;border-radius:0 4px 4px 0;background:#1DA851;transition:width .45s cubic-bezier(.25,.46,.45,.94)}
.mts .mts-screen{animation:mts-in .38s ease both}
@keyframes mts-in{from{opacity:0;transform:translateY(calc(var(--u)*12))}to{opacity:1;transform:none}}

/* Botón de avance (pantallas 1 y 2): el mismo verde, sin icono ni latido */
.mts .mts-next{animation:none;min-height:calc(var(--u)*60)}

/* Pantalla 1: titular y oferta, con más aire */
.mts .mts-screen-0{gap:calc(var(--u)*26)}
.mts .mts-screen-0 h1{font-size:calc(var(--u)*43)}
.mts .mts-screen-0 .mt-sub{font-size:calc(var(--u)*17)}
.mts .mts-screen-0 .mts-next{margin-top:calc(var(--u)*8)}

/* Listas */
.mts-pair{display:grid;grid-template-columns:minmax(0,1fr);gap:calc(var(--u)*14);width:100%}
.mts-card{width:100%;overflow:hidden;border-radius:calc(var(--u)*16);text-align:left}
.mts-card.mt-others{border:1px solid #DDE0E5;background:#F4F5F7;color:#4B5260}
.mts-card.mt-us{border:2px solid var(--teal);background:#fff;color:var(--ink)}
.mts-card h2{margin:0;padding:calc(var(--u)*10) calc(var(--u)*14);text-align:center;font:800 calc(var(--u)*21)/1.05 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.015em;text-transform:uppercase;border-bottom:1px solid #DDE0E5}
.mts-card.mt-us h2{background:var(--teal-soft);border-bottom-color:#CDE6E1}
.mts-card.mt-us h2 .mt-brand>div{font-size:calc(var(--u)*21)!important}
.mts-card h2 small{display:block;margin-top:calc(var(--u)*2);font:600 calc(var(--u)*11.5)/1.2 Inter,system-ui,sans-serif;letter-spacing:.02em;text-transform:none;color:var(--teal)}
.mts-card ul{list-style:none;margin:0;padding:calc(var(--u)*4) calc(var(--u)*16)}
.mts-card li{align-items:center;gap:calc(var(--u)*10);padding:calc(var(--u)*9) 0;border-top:1px solid #E3E6EA;font:500 calc(var(--u)*14.5)/1.3 Inter,system-ui,sans-serif}
.mts-card li:first-child{border-top:0}
.mts-card.mt-us li{font-weight:600;border-top-color:#DCEEEA}
.mts-card .mt-cell svg{width:calc(var(--u)*19);height:calc(var(--u)*19);padding:calc(var(--u)*3.5);margin:0}

/* Pantalla 2: solo la lista de otras agencias, grande */
.mts .mts-screen-1{gap:calc(var(--u)*30)}
.mts .mts-screen-1 .mts-card h2{padding:calc(var(--u)*18) calc(var(--u)*14);font-size:calc(var(--u)*34)}
.mts .mts-screen-1 .mts-card li{padding:calc(var(--u)*22) 0;font-size:calc(var(--u)*19);gap:calc(var(--u)*13)}
.mts .mts-screen-1 .mts-card .mt-cell svg{width:calc(var(--u)*27);height:calc(var(--u)*27);padding:calc(var(--u)*5.5)}

/* Pantalla 3: la lista de Acros Software entra un momento después */
.mts .mts-screen-2 .mts-card.mt-us{animation:mts-us .5s .35s ease both}
@keyframes mts-us{from{opacity:0;transform:translateY(calc(var(--u)*22))}to{opacity:1;transform:none}}

@media (min-width:760px) and (orientation:landscape){
  .mts .mts-screen-0 h1{font-size:calc(var(--u)*72)}
  .mts .mts-screen-0 .mt-sub{font-size:calc(var(--u)*22)}
  .mts .mts-screen-1 .mts-card{max-width:calc(var(--u)*620)}
  .mts-pair{grid-template-columns:repeat(2,minmax(0,1fr));gap:calc(var(--u)*20);align-items:stretch}
  .mts-pair .mts-card{display:flex;flex-direction:column}
  .mts-pair .mts-card h2{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:calc(var(--u)*76)}
  .mts .mts-screen-2 .mts-card li{padding:calc(var(--u)*17) 0;font-size:calc(var(--u)*17)}
  .mts-card h2{font-size:calc(var(--u)*26)}
  .mts-card.mt-us h2 .mt-brand>div{font-size:calc(var(--u)*26)!important}
  .mts-card h2 small{font-size:calc(var(--u)*13)}
  .mts .mts-next{max-width:calc(var(--u)*470)}
}

@media (prefers-reduced-motion:reduce){.mts .mts-screen,.mts .mts-screen-2 .mts-card.mt-us{animation:none}.mts-top i{transition:none}}
`;
