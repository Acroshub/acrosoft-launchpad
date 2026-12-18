const COLORS = ["#1877F2", "#0a57d0", "#00a884", "#9B59B6", "#E67E22", "#E91E63", "#3498DB", "#2ECC71"];

/** Mismo color siempre para la misma cuenta: sale del id (lo usa el icono del selector de cuentas y el de Tiempo de servicio). */
export const colorFor = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = id.charCodeAt(i) + ((h << 5) - h);
  return COLORS[Math.abs(h) % COLORS.length];
};
