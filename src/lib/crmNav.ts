// Abrir una pestaña de Ajustes desde cualquier parte del CRM (p. ej. «Gestionar
// plantillas» desde un selector de plantilla) sin pasar callbacks por cada nivel.
// Crm.tsx escucha el evento y cambia de vista.
import type { SettingsTabId } from "@/components/crm/CrmSettings";

export const OPEN_SETTINGS_EVENT = "crm:open-settings-tab";

export function openSettingsTab(tab: SettingsTabId) {
  window.dispatchEvent(new CustomEvent<SettingsTabId>(OPEN_SETTINGS_EVENT, { detail: tab }));
}
