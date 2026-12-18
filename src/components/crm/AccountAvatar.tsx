import { colorFor } from "@/lib/accountColor";

/** Icono de una cuenta: cuadro de color con la inicial del negocio (el mismo del selector de cuentas). */
const AccountAvatar = ({ id, name, className }: { id: string; name: string; className: string }) => (
  <span
    aria-hidden
    className={`rounded-lg flex items-center justify-center text-white font-bold shrink-0 ${className}`}
    style={{ backgroundColor: colorFor(id) }}
  >
    {name.trim()[0]?.toUpperCase() ?? "?"}
  </span>
);

export default AccountAvatar;
