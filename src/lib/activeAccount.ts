/**
 * Cuenta en la que se está trabajando. Viaja en cada consulta a la base de datos
 * (cabecera x-account-id) para que solo devuelva y escriba filas de esa cuenta.
 * No concede permisos: eso lo deciden las reglas de la base de datos.
 */
let activeAccountId: string | null = null;

export const setActiveAccountId = (id: string | null) => {
  activeAccountId = id;
};

export const accountFetch: typeof fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  // Solo la API de datos: las Edge Functions rechazarían una cabecera que no esperan (CORS).
  if (!activeAccountId || !url.includes("/rest/v1/")) return fetch(input, init);
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set("x-account-id", activeAccountId);
  return fetch(input, { ...init, headers });
};

const storageKey = (userId: string) => `crm_account:${userId}`;

export const readSavedAccountId = (userId: string) => localStorage.getItem(storageKey(userId));

export const saveAccountId = (userId: string, accountId: string) =>
  localStorage.setItem(storageKey(userId), accountId);
