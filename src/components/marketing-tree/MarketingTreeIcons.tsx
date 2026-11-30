// Iconos propios de /marketing-tree: árbol, motosierra, bandera de EE.UU. y los logos de Facebook e Instagram (Meta y Google viven en PartnerBadgeLogos).
// Van en SVG y no como emoji: no hay emoji de motosierra y en Windows la bandera sale como «US».

export const TreeIcon = () => (
  <svg viewBox="0 0 48 48" role="img" aria-label="Árbol">
    <path d="M21 29h6l1.5 17h-9z" fill="#7A4E2D" />
    <path d="M24 2c-6 0-10.6 4-11.4 9.2C7.6 12 4 16 4 21c0 5.8 4.9 10.2 10.8 10.2 2 0 3.8-.5 5.4-1.4 1 .8 2.4 1.2 3.8 1.2s2.8-.4 3.8-1.2c1.600.9 3.400 1.400 5.400 1.4C39.1 31.200 44 26.800 44 21c0-5-3.600-9-8.600-9.8C34.600 6 30 2 24 2z" fill="#2F7D3B" />
    <path d="M24 2c-6 0-10.6 4-11.4 9.2C7.6 12 4 16 4 21c0 3.2 1.5 6 3.900 7.9C8 21.600 12.200 17.600 17 16.800 16.600 10 19.600 4.600 24 2z" fill="#46A152" />
  </svg>
);

export const ChainsawIcon = () => (
  <svg viewBox="0 0 92 48" role="img" aria-label="Motosierra">
    {/* barra con la cadena dentada */}
    <path d="M40 23h42a9 9 0 0 1 0 18H40z" fill="#2B2F33" />
    <path d="M44 23.500l3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4M44 40.500l3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4 3 4 3-4M89 27l4 3-4 3 3 3.500-5 .500" fill="#2B2F33" />
    <path d="M40 26.500h42a5.500 5.500 0 0 1 0 11H40z" fill="#D3D9E0" />
    <path d="M46 32h33" stroke="#8B949E" strokeWidth="2.200" strokeLinecap="round" />
    {/* asa superior y empuñadura trasera */}
    <path d="M15 20C16 4 40 2 43 20" fill="none" stroke="#1F2326" strokeWidth="5" strokeLinecap="round" />
    <path d="M13 24H5.500a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3H15" fill="none" stroke="#1F2326" strokeWidth="4.600" strokeLinejoin="round" />
    {/* motor */}
    <path d="M12 22a4 4 0 0 1 4-4h24l8 8v14a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5z" fill="#F26A1B" />
    <path d="M12 36h36v4a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5z" fill="#2B2F33" />
    <circle cx="25" cy="27.500" r="5.500" fill="#2B2F33" />
    <circle cx="25" cy="27.500" r="2" fill="#D3D9E0" />
    <path d="M35 24h6M36 29.500h7" stroke="#8F3A08" strokeWidth="2.200" strokeLinecap="round" />
  </svg>
);

export const UsFlagIcon = () => (
  <svg viewBox="0 0 26 18" role="img" aria-label="Bandera de Estados Unidos">
    <rect width="26" height="18" rx="2.2" fill="#fff" />
    {[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} y={(i * 18) / 13} width="26" height={18 / 13} fill="#B22234" />)}
    <rect width="11" height={(7 * 18) / 13} fill="#3C3B6E" />
    {[0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={2.2 + c * 3.3 + (r % 2) * 1.1} cy={1.6 + r * 2.1} r=".5" fill="#fff" />))}
    <rect width="26" height="18" rx="2.2" fill="none" stroke="rgba(0,0,0,.18)" />
  </svg>
);

/** Logo de Facebook (trazado de Simple Icons) en el azul de la marca. */
export const FacebookLogo = () => (
  <svg viewBox="0 0 24 24" role="img" aria-label="Facebook">
    <path fill="#0866FF" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
  </svg>
);

/** Logo de Instagram: cámara redondeada con el degradado de la marca. */
export const InstagramLogo = () => (
  <svg viewBox="0 0 24 24" role="img" aria-label="Instagram">
    <defs>
      <radialGradient id="mt-ig" cx="30%" cy="107%" r="150%">
        <stop offset="0" stopColor="#FDF497" />
        <stop offset=".1" stopColor="#FDF497" />
        <stop offset=".45" stopColor="#FD5949" />
        <stop offset=".6" stopColor="#D6249F" />
        <stop offset=".9" stopColor="#285AEB" />
      </radialGradient>
    </defs>
    <rect width="24" height="24" rx="6.5" fill="url(#mt-ig)" />
    <rect x="4.2" y="4.2" width="15.600" height="15.600" rx="4.800" fill="none" stroke="#fff" strokeWidth="1.800" />
    <circle cx="12" cy="12" r="3.7" fill="none" stroke="#fff" strokeWidth="1.800" />
    <circle cx="16.600" cy="7.400" r="1.150" fill="#fff" />
  </svg>
);
