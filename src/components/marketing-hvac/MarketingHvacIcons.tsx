// Iconos propios de /marketing-hvac: unidad exterior de aire acondicionado (condensador con su ventilador) y copo de nieve junto a una llama (frío y calor, lo que
// hace un negocio de HVAC). La bandera de EE.UU. y los logos de Facebook, Instagram, Meta y Google son los mismos de /marketing-tree. Van en SVG y no como emoji:
// así se ven igual en todos los dispositivos. Colores de HVAC: azul profundo y rojo-naranja, los mismos de /website-hvac.

/** Unidad exterior de A/C: tapa, rejilla redonda con las aspas del ventilador y patas. */
export const AcUnitIcon = () => (
  <svg viewBox="0 0 56 48" role="img" aria-label="Unidad de aire acondicionado">
    <rect x="4" y="7" width="48" height="36" rx="4" fill="#DCE6F1" stroke="#0B3A6E" strokeWidth="1.800" />
    <rect x="2" y="3" width="52" height="7" rx="2.500" fill="#8FA6BE" stroke="#0B3A6E" strokeWidth="1.800" />
    <rect x="9" y="43" width="8" height="4" rx="1" fill="#2B2F33" />
    <rect x="39" y="43" width="8" height="4" rx="1" fill="#2B2F33" />
    {/* rejilla y aspas */}
    <circle cx="28" cy="26" r="14.500" fill="#fff" stroke="#0B3A6E" strokeWidth="1.600" />
    <circle cx="28" cy="26" r="10.500" fill="none" stroke="#9DB3CA" strokeWidth="1" />
    <g fill="#0B3A6E">
      {[0, 120, 240].map((a) => (
        <path key={a} transform={`rotate(${a} 28 26)`} d="M28 26C21.500 19.500 23 13.500 29.500 14C33 17 32 22.500 28 26z" />
      ))}
    </g>
    <circle cx="28" cy="26" r="2.800" fill="#E23D28" stroke="#fff" strokeWidth="1" />
  </svg>
);

/** Copo de nieve (frío) y llama (calor), lado a lado. */
export const ThermoIcon = () => (
  <svg viewBox="0 0 64 48" role="img" aria-label="Frío y calor">
    {/* copo de nieve: tres ejes con sus ramitas */}
    <g fill="none" stroke="#1D78D6" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round">
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a} 18 24)`}>
          <path d="M18 8V40" />
          <path d="M13 13L18 18L23 13M13 35L18 30L23 35" strokeWidth="2.200" />
        </g>
      ))}
    </g>
    <circle cx="18" cy="24" r="2.600" fill="#fff" stroke="#1D78D6" strokeWidth="1.800" />
    {/* llama con su corazón amarillo */}
    <path d="M48 4C49.500 12 59 17 59 29a11 11 0 0 1-22 0c0-5 3-8.500 5-11.500.600 3 2 5 4 5C45.500 15 46 9 48 4z" fill="#E23D28" stroke="#9A2415" strokeWidth="1.600" strokeLinejoin="round" />
    <path d="M48 44a6.500 6.500 0 0 1-6.500-6.500c0-3.500 3-5 4-8 1.500 1.500 2 3 2 3 1-1.500 1-3 1-4.500 2.500 2.500 6 5 6 9.500A6.500 6.500 0 0 1 48 44z" fill="#FFC24B" />
  </svg>
);
