// Iconos propios de /carpentry: una escalera de madera con su pasamanos y un serrucho (finish carpentry: escaleras, pisos, muebles). La bandera de EE.UU. y
// los logos de Facebook, Instagram, Meta y Google son los mismos de /marketing-tree. Van en SVG y no como emoji: así se ven igual en todos los dispositivos.

/** Escalera de 4 peldaños con balaustres y pasamanos. */
export const StairsIcon = () => (
  <svg viewBox="0 0 56 48" role="img" aria-label="Escalera de madera">
    <path d="M3 46V36h12v-7h12v-7h12v-7h14v31z" fill="#C98A4B" stroke="#6B4220" strokeWidth="1.800" strokeLinejoin="round" />
    <path d="M3 36h12M15 29h12M27 22h12M39 15h14" stroke="#E9BE85" strokeWidth="3" />
    <path d="M9 34V23M21 27V16M33 20V9M46 13V5" stroke="#6B4220" strokeWidth="2.200" strokeLinecap="round" />
    <path d="M6 24L47 4" stroke="#4A2C12" strokeWidth="3.600" strokeLinecap="round" />
  </svg>
);

/** Serrucho con mango de madera. */
export const SawIcon = () => (
  <svg viewBox="0 0 72 48" role="img" aria-label="Serrucho">
    <path d="M26 14L69 24v7l-4-3.500-3 6-4-4.500-3 6-4-4.500-3 6-4-4.500-3 6-4-4.500-3 6-4-4.500-5 4z" fill="#D3D9E0" stroke="#59616B" strokeWidth="1.600" strokeLinejoin="round" />
    <path d="M4 14c0-4 3-6 7-6h12c4 0 7 3 7 7v19c0 4-3 7-7 7H11c-4 0-7-3-7-7z" fill="#C98A4B" stroke="#6B4220" strokeWidth="1.800" />
    <rect x="10" y="17" width="12" height="15" rx="6" fill="#fff" stroke="#6B4220" strokeWidth="1.800" />
    <circle cx="26" cy="19" r="1.600" fill="#4A2C12" />
    <circle cx="26" cy="30" r="1.600" fill="#4A2C12" />
  </svg>
);
