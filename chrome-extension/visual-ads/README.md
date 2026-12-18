# Visual Ads — extensión de Chrome

Pone un botón **Guardar** sobre cada anuncio de la Biblioteca de Anuncios de Meta
(`facebook.com/ads/library`) y lo manda al tablero **Visual Ads** del CRM. Un anuncio a la vez, siempre por un
clic tuyo.

Guarda **referencias** (las URLs de imagen/video de Meta) y una **miniatura chica** propia; nunca el video.

## Instalar (una vez)

1. En el CRM: **Visual Ads › Extensión › Crear llave**. Cópiala (solo se muestra una vez).
2. En Chrome abre `chrome://extensions`, activa **Modo de desarrollador** (arriba a la derecha).
3. **Cargar descomprimida** y elige esta carpeta (`chrome-extension/visual-ads`).
4. Clic en el icono de la extensión → pega la llave → **Guardar llave** (comprueba la conexión).

## Usar

- Entra a la Biblioteca de Anuncios, busca, y toca **Guardar** sobre el anuncio.
- Cada anuncio muestra, junto al botón, **cuántos días lleva corriendo** (se calcula con la fecha «Started running
  on» que da la Biblioteca; no hace falta guardarlo). Pasados **90 días** el chip se pinta de **ámbar**: si un anuncio
  sigue vivo después de tanto, casi seguro le está funcionando. Gris = ya terminó (cuenta del inicio al fin).
- Tras guardar se abre un panel: ★ favorito, etiquetas (coma o Enter), **Actualizar datos** (renueva las
  URLs que caducan), **Quitar**.
- **Diagnóstico** copia lo que la extensión leyó del anuncio: sirve para corregirla si Meta cambia su diseño.

## Archivos

| Archivo | Qué hace |
| --- | --- |
| `parse.js` | Funciones puras: ID, fechas, estado, destino real de los links (con pruebas en `src/lib/vaParse.test.ts`) |
| `extract.js` | Lee un anuncio del DOM (con pruebas en `src/lib/vaExtract.test.ts`) |
| `content.js` | El botón y el panel sobre cada anuncio |
| `background.js` | Habla con el CRM y hace la miniatura |
| `options.html/js` | Pegar y probar la llave |

La llave (`vad_…`) solo vive en este navegador; en el CRM se guarda únicamente su huella, y se puede revocar
desde **Visual Ads › Extensión**.
