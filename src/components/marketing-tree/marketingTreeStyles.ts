// CSS de la landing /marketing-tree (clases `mt-`). TODO CABE EN UNA SOLA PANTALLA: cada medida es un múltiplo de `--u`, una unidad que sale del ancho Y del
// alto de la ventana (lienzo de 390×699 en vertical y de 1040×765 en horizontal), así la página entera se encoge o crece junta sin necesitar scroll.
// `--u` tiene un piso de 0.74px para que el texto siga siendo legible: en pantallas diminutas (o un celular acostado) se permite desplazar en vez de cortar.

export const MT_FONT_HREF = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Inter:wght@400;500;600;700&display=swap";

export const MT_CSS = `
.mt-root{--u:max(.74px,min(.2564vw,.1431vh,1.35px));--ink:#12151C;--body:#3C4350;--teal:#0F766E;--teal-soft:#E3F3F0;--red:#C92F23;
  position:relative;isolation:isolate;box-sizing:border-box;height:100vh;overflow-x:hidden;overflow-y:auto;background:#fff;color:var(--ink);font-family:Inter,system-ui,sans-serif;text-align:center;-webkit-text-size-adjust:100%}
@supports (height:100dvh){.mt-root{--u:max(.74px,min(.2564vw,.1431dvh,1.35px));height:100dvh}}
.mt-root *,.mt-root *::before,.mt-root *::after{box-sizing:border-box}

/* Fondo: blanco con una foto de tree service transparente */
.mt-bg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:url(/marketing-tree/fondo-movil.webp) center/cover no-repeat;opacity:.11}

.mt-wrap{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*19);min-height:100%;max-width:calc(var(--u)*540);margin:0 auto;
  padding:calc(var(--u)*12) calc(var(--u)*18) calc(var(--u)*16 + env(safe-area-inset-bottom))}

.mt-icons{display:flex;align-items:flex-end;justify-content:center;gap:calc(var(--u)*16)}
.mt-icons{margin-bottom:calc(var(--u)*-4)}
.mt-icons svg{display:block;width:auto;height:calc(var(--u)*27);filter:drop-shadow(0 1px 1px rgba(0,0,0,.12))}
.mt-icons svg:last-child{height:calc(var(--u)*21);margin-bottom:calc(var(--u)*2)}

.mt-root h1{margin:0;max-width:100%;font:800 calc(var(--u)*38)/1 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.005em;text-transform:uppercase;color:var(--ink);text-wrap:balance}
.mt-root h1 .mt-free{display:table;margin:calc(var(--u)*10) auto 0;padding:calc(var(--u)*4) calc(var(--u)*14) calc(var(--u)*3);border-radius:calc(var(--u)*8);background:var(--red);color:#fff;font-size:1.3em;line-height:1;transform:rotate(-1.2deg)}

.mt-logos{display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*22);margin:0;padding:0;list-style:none}
.mt-logos li{display:flex}
.mt-logos svg{display:block;width:auto;height:calc(var(--u)*23)}
.mt-logos li:first-child svg{height:calc(var(--u)*19);width:calc(var(--u)*27)}
.mt-logos svg.ct-badge-logo--g{width:calc(var(--u)*23)}

.mt-sub{margin:0;max-width:34em;font:500 calc(var(--u)*14.5)/1.35 Inter,system-ui,sans-serif;color:var(--body);text-wrap:balance;margin-top:calc(var(--u)*-6)}

/* ── Tabla comparativa ── */
.mt-table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;text-align:left}
.mt-table th,.mt-table td{width:50%;padding:calc(var(--u)*10) calc(var(--u)*9);border-style:solid;vertical-align:middle}
.mt-table th{text-align:center;font:700 calc(var(--u)*18)/1.05 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.015em;text-transform:uppercase}
.mt-table th small{display:block;margin-top:calc(var(--u)*3);font:600 calc(var(--u)*10.5)/1.2 Inter,system-ui,sans-serif;letter-spacing:.02em;text-transform:none;color:var(--teal)}
.mt-table td{font:500 calc(var(--u)*13)/1.3 Inter,system-ui,sans-serif}
.mt-table .mt-others{background:rgba(244,245,247,.94);border-color:#DDE0E5;border-width:0 0 1px 1px;color:#4B5260}
.mt-table th.mt-others{border-top-width:1px;border-top-left-radius:calc(var(--u)*12);color:#5B6270}
.mt-table tr:last-child td.mt-others{border-bottom-left-radius:calc(var(--u)*12)}
.mt-table .mt-us{background:rgba(255,255,255,.96);border-color:var(--teal);border-width:0 2px 1px;border-bottom-color:#CDE6E1;color:var(--ink);font-weight:600}
.mt-table th.mt-us{background:var(--teal-soft);border-top-width:2px;border-radius:calc(var(--u)*12) calc(var(--u)*12) 0 0;color:var(--ink)}
.mt-table tr:last-child td.mt-us{border-bottom:2px solid var(--teal);border-radius:0 0 calc(var(--u)*12) calc(var(--u)*12)}
.mt-brand{display:flex;justify-content:center}
.mt-brand>div{font-size:calc(var(--u)*18)!important;cursor:default!important;text-transform:none;letter-spacing:-.02em}
.mt-cell{display:flex;align-items:flex-start;gap:calc(var(--u)*5)}
.mt-cell svg{flex:none;width:calc(var(--u)*13);height:calc(var(--u)*13);margin-top:calc(var(--u)*1);padding:calc(var(--u)*2);border-radius:50%;fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}
.mt-others .mt-cell svg{background:var(--red)}
.mt-us .mt-cell svg{background:var(--teal)}
.mt-cell span{min-width:0}

/* ── Botón de WhatsApp ── */
.mt-cta{display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*12);width:100%;max-width:calc(var(--u)*430);margin:0 0 calc(var(--u)*4);padding:calc(var(--u)*12) calc(var(--u)*14);
  border:0;border-radius:calc(var(--u)*16);background:#15883F;color:#fff;cursor:pointer;box-shadow:0 calc(var(--u)*4) 0 #0D5F2B,0 calc(var(--u)*10) calc(var(--u)*24) rgba(21,136,63,.32);animation:mt-pulse 2.4s ease-in-out infinite;transition:background .15s}
.mt-cta:hover{background:#127636}
.mt-cta:focus-visible{outline:3px solid #12151C;outline-offset:3px}
.mt-cta>svg{flex:none;width:calc(var(--u)*36);height:calc(var(--u)*36)}
.mt-cta span{display:block;min-width:0}
.mt-cta b{display:block;font:800 calc(var(--u)*26)/1 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.015em;text-transform:uppercase}
.mt-cta small{display:block;margin-top:calc(var(--u)*3);font:600 calc(var(--u)*12.5)/1.25 Inter,system-ui,sans-serif}
@keyframes mt-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.022)}}
@media (prefers-reduced-motion:reduce){.mt-cta{animation:none}}

/* ── Pantallas horizontales (computadora, tablet acostada) ── */
@media (min-width:760px) and (orientation:landscape){
  .mt-root{--u:max(.74px,min(.0962vw,.1307vh,1.5px))}
  .mt-bg{background-image:url(/marketing-tree/fondo-desktop.webp);background-position:center 62%}
  .mt-wrap{max-width:calc(var(--u)*860);gap:calc(var(--u)*22);padding-left:calc(var(--u)*20);padding-right:calc(var(--u)*20)}
  .mt-icons svg{height:calc(var(--u)*40)}
  .mt-icons svg:last-child{height:calc(var(--u)*31)}
  .mt-root h1{font-size:calc(var(--u)*62)}
  .mt-root h1 .mt-free{font-size:1.15em}
  .mt-logos{gap:calc(var(--u)*30)}
  .mt-logos svg{height:calc(var(--u)*30)}
  .mt-logos li:first-child svg{height:calc(var(--u)*25);width:calc(var(--u)*36)}
  .mt-logos svg.ct-badge-logo--g{width:calc(var(--u)*30)}
  .mt-sub{max-width:none;font-size:calc(var(--u)*19)}
  .mt-table th,.mt-table td{padding:calc(var(--u)*13) calc(var(--u)*18)}
  .mt-table th{font-size:calc(var(--u)*24)}
  .mt-table th small{font-size:calc(var(--u)*13)}
  .mt-table td{font-size:calc(var(--u)*17)}
  .mt-brand>div{font-size:calc(var(--u)*24)!important}
  .mt-cell{gap:calc(var(--u)*10);align-items:center}
  .mt-cell svg{width:calc(var(--u)*19);height:calc(var(--u)*19);padding:calc(var(--u)*3.5);margin:0}
  .mt-cta{max-width:calc(var(--u)*470)}
  .mt-cta b{font-size:calc(var(--u)*32)}
  .mt-cta small{font-size:calc(var(--u)*14)}
  .mt-cta>svg{width:calc(var(--u)*44);height:calc(var(--u)*44)}
}

/* ── Popup del formulario (va en un portal, fuera de .mt-root). Los campos miden 16px: con menos, el iPhone hace zoom al tocarlos. ── */
.mt-form{padding:22px 18px 18px;font-family:Inter,system-ui,sans-serif;color:#12151C;text-align:center}
.mt-form h2{margin:0 24px 4px;font:800 30px/1 'Barlow Condensed','Arial Narrow',Arial,sans-serif;text-transform:uppercase}
.mt-form .mt-lead{margin:0 0 16px;font-size:14.5px;line-height:1.4;color:#3C4350}
.mt-form form{text-align:left}
.mt-field{display:block;margin:0 0 12px}
.mt-field>span{display:flex;align-items:center;gap:6px;margin:0 0 5px;font:700 13.5px/1.25 Inter,system-ui,sans-serif}
.mt-field>span svg{width:17px;height:17px;color:#25D366}
.mt-in,.mt-form .mt-tel select,.mt-form .mt-tel input{height:48px;min-height:48px;border:1.5px solid #C9CED6;border-radius:11px;background:#fff;color:#12151C;font:400 16px/1.3 Inter,system-ui,sans-serif}
.mt-in{display:block;width:100%;padding:11px 13px;appearance:none;-webkit-appearance:none}
.mt-form .mt-tel select{padding:0 6px}
.mt-form .mt-tel input{padding:0 13px}
.mt-in::placeholder,.mt-form .mt-tel input::placeholder{color:#9AA1AC}
.mt-in:focus,.mt-form .mt-tel select:focus,.mt-form .mt-tel input:focus{outline:3px solid rgba(15,118,110,.28);outline-offset:0;border-color:#0F766E;box-shadow:none}
.mt-err{margin:4px 0 0;padding:10px 12px;border-radius:10px;background:#FBE3DF;color:#8E2A1F;font:600 14px/1.35 Inter,system-ui,sans-serif}
.mt-send{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;margin-top:14px;padding:12px 16px;border:0;border-radius:13px;background:#15883F;color:#fff;
  font:800 21px/1 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.02em;text-transform:uppercase;cursor:pointer;box-shadow:0 4px 0 #0D5F2B}
.mt-send:disabled{opacity:.55;cursor:default;filter:grayscale(.3)}
.mt-legal{margin:10px 0 0;text-align:center;font-size:12px;line-height:1.4;color:#747B86}
`;
