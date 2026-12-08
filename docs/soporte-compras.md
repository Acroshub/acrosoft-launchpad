# Soporte de compras antiguas

Desde diciembre de 2026 no hay cobros en línea (se retiró Stripe). Quien ya compró escribe al WhatsApp +591 57697071.

## Cómo verificar la compra

Pide el correo con el que compró y búscalo en la tabla `ebook_orders` de Supabase.

## Qué reenviar

| Producto | Qué se entrega |
|---|---|
| Guía TOEFL B2 | ZIP `ebook-deliverables/toefl-b2/TOEFL-B2-Guia-Completa-Bonos.zip` y acceso a `/toefl-plataforma` (contraseña: la del secret `TOEFL_LAB_PASSWORD`, también va en el correo de compra) |
| Guía DELF A2 | ZIP `ebook-deliverables/delf-a2/DELF-A2-Guia-Completa-Bonos.zip` |
| Primeros Auxilios del Bebé | Acceso a `/primeros-auxilios-bebe-app` (contraseña: secret `PRIMEROS_AUXILIOS_BEBE_APP_PASSWORD`, también en el correo de compra) |
| Kit Piscinas | El enlace guardado en el secret `PISCINAS_ZIP_URL` |
| +50 Anuncios Tree Services | https://drive.google.com/file/d/1K-mbNjJBqJlkJ_ZC-AXWhAtqPqQc7af_/view?usp=sharing |

Los secrets de Supabase no se pueden volver a leer desde el panel: guarda las contraseñas en tu gestor de contraseñas o
cópialas de un correo de compra ya enviado.
