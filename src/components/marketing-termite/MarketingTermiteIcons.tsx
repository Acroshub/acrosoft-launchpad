// Iconos propios de /marketing-termite: casa cubierta por la carpa de fumigación (termite tenting) y una termita vista desde arriba. La bandera de EE.UU. y los logos
// de Facebook, Instagram, Meta y Google son los mismos de /marketing-tree. Van en SVG y no como emoji: no hay emoji de termita ni de carpa.

/** Casa (techo a dos aguas y chimenea) cubierta por la carpa a rayas, con el faldón oscuro abajo: la silueta se nota debajo de la lona. */
export const TentHouseIcon = () => (
  <svg viewBox="0 0 56 48" role="img" aria-label="Casa con carpa de fumigación">
    <defs>
      <clipPath id="mtm-tent"><path d="M5 43V27L25 9l3 2.800V6h7v10.500L51 27v16z" /></clipPath>
    </defs>
    <path d="M5 43V27L25 9l3 2.800V6h7v10.500L51 27v16z" fill="#FFF6EA" />
    <g clipPath="url(#mtm-tent)" fill="#F26A1B">
      {[1, 3, 5, 7].map((i) => <rect key={i} x={5 + i * 5.750} y="0" width="5.750" height="48" />)}
    </g>
    <path d="M5 43V27L25 9l3 2.800V6h7v10.500L51 27v16z" fill="none" stroke="#8A3B0B" strokeWidth="1.800" strokeLinejoin="round" />
    <rect x="3" y="40" width="50" height="5" rx="1.500" fill="#2B2F33" />
  </svg>
);

/** Termita vista desde arriba: cabeza con antenas y mandíbulas, tórax, abdomen en segmentos y tres pares de patas. */
export const TermiteIcon = () => (
  <svg viewBox="0 0 64 48" role="img" aria-label="Termita">
    {/* patas y antenas */}
    <g fill="none" stroke="#4A2C10" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 19l-6-9-3-1M25 17.500l1-10-3-2M30 19.500l5-9 3-1" />
      <path d="M20 28.500l-6 9-3 1M25 30.500l1 10-3 2M30 28.500l5 9 3 1" />
      <path d="M8.500 19.500C7 14 4 10.500 1.500 9M12 18.500c.5-6-1-10.500-3-13.500" strokeWidth="1.500" />
    </g>
    {/* abdomen, tórax y cabeza */}
    <ellipse cx="46" cy="24" rx="16" ry="10.500" fill="#E7BC82" stroke="#8A5A2B" strokeWidth="1.400" />
    <path d="M38.500 14.500c2 5.500 2 14.500 0 19M45 13.600c1.800 6 1.800 14.800 0 20.800M51.500 14.500c1.800 5.500 1.800 14.500 0 19" fill="none" stroke="#B8793A" strokeWidth="1.200" />
    <ellipse cx="25" cy="24" rx="8" ry="7.500" fill="#D9A05B" stroke="#8A5A2B" strokeWidth="1.400" />
    <circle cx="11" cy="24" r="6.500" fill="#8A4F1D" stroke="#4A2C10" strokeWidth="1.400" />
    <path d="M5 22.500l-3 1.500 3 1.500z" fill="#4A2C10" />
    <circle cx="9" cy="21.500" r="1" fill="#FFF6EA" />
    <circle cx="9" cy="26.500" r="1" fill="#FFF6EA" />
  </svg>
);
