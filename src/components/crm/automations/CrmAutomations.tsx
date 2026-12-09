// Automatizaciones (vista "comunicaciones" del menú): listado ↔ editor. Solo el superadmin (cuenta principal o subcuentas).
import { useState } from "react";
import AutomationList from "./AutomationList";
import AutomationEditor from "./AutomationEditor";

const OPEN_KEY = "crm_open_automation";

const CrmAutomations = () => {
  // Al llegar desde el listado de la cuenta principal se abre directo la automatización elegida
  const [openId, setOpenId] = useState<string | null>(() => {
    const id = sessionStorage.getItem(OPEN_KEY);
    if (id) sessionStorage.removeItem(OPEN_KEY);
    return id;
  });

  return openId
    ? <AutomationEditor key={openId} id={openId} onBack={() => setOpenId(null)} />
    : <AutomationList onOpen={setOpenId} />;
};

export default CrmAutomations;
