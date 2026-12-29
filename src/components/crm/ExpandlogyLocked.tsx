import { Lock } from "lucide-react";

const ExpandlogyLocked = () => (
  <div className="flex flex-col items-center justify-center py-24 text-center gap-3">
    <Lock size={30} className="text-muted-foreground/30" />
    <p className="text-sm font-medium text-muted-foreground">Solo Daniel Acero tiene acceso</p>
  </div>
);

export default ExpandlogyLocked;
