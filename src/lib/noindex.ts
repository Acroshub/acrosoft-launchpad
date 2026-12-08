/** Pone/quita meta robots noindex mientras la página está montada (páginas que no deben salir en buscadores). */
export function addNoindex(): () => void {
  const robots = document.createElement("meta");
  robots.name = "robots";
  robots.content = "noindex, nofollow";
  document.head.appendChild(robots);
  return () => robots.remove();
}
