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

Sobre cada anuncio de la Biblioteca:

- **Capas · 12**: cuántos anuncios usan el mismo creativo (copias = señal de que lo escalaron).
- **Días corriendo**: ámbar con llama si pasa de **90 días**; gris si ya terminó.
- **Guardar**: lo manda al CRM con lo que buscaste como etiqueta (buscar «tree service» → etiqueta `tree service`).
  Después abre un panel: etiquetas (Enter para añadir, × para quitar, sugerencias de tus etiquetas del CRM y las
  últimas que usaste), ★ favorito, ↻ actualizar, papelera (toca dos veces), ⓘ copiar diagnóstico.

Abajo a la derecha:

- **+90 días**: atenúa los anuncios que no pasan de 90 días (se recuerda entre visitas). Al lado, cuántos pasan de
  90 sobre los que hay en pantalla.
- Punto verde = conectado al CRM; si falta la llave aparece **Conectar**.

**Se mantiene al día solo:** cuando aparece en pantalla un anuncio que YA guardaste y sus URLs tienen más de 3 días
(caducan), cambió de estado o le falta la miniatura, se renuevan en segundo plano, de a uno. Nunca guarda anuncios
nuevos ni toca tus etiquetas o favoritos.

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
