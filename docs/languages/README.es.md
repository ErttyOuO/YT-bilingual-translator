# <img src="../../icons/brand-cc-128.png" width="48" height="48" align="middle" alt="YT Bilingual Translator"> YT Bilingual Subtitle Translator

Extensión open-source para Firefox que convierte los subtítulos de YouTube en una capa de aprendizaje con subtítulos bilingües y tarjetas de vocabulario.

[繁體中文](../../README.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md) · [简体中文](./README.zh-CN.md)

[Créditos y componentes de terceros](../../README.md#參考專案與致謝)

![Vista previa de la interfaz](../assets/cover.svg)

## Funciones principales

- Muestra subtítulos originales y la traducción al idioma de destino elegido por el usuario.
- Usa un motor transcript-first basado en timedtext / json3 cuando está disponible.
- Une fragmentos de subtítulos automáticos para mejorar la lectura.
- Traduce por lotes las próximas líneas para reducir esperas.
- Cambia automáticamente entre proveedores gratuitos si uno falla o se limita.
- Tarjetas interactivas para vocabulario inglés con explicación EN-EN y EN-ZH.
- Lista local de vocabulario con exportación JSON.
- Posición de subtítulos arrastrable por video.

![YouTube · English CC + 繁體中文](../assets/youtube-calculus.png)

[3Blue1Brown · The essence of calculus · 0:31](https://www.youtube.com/watch?v=WUvTyaaNkzM&t=31s) · [broad · 🔎](../assets/youtube-lookup.png) · [broad · 📖](../assets/youtube-word-card.png)

[Subtítulos especiales · 5 capturas de la versión de prueba](../STYLED_CAPTIONS.md) · [Ver el GIF de 8 segundos](../STYLED_CAPTIONS.md#雙語字幕動態展示)

## Uso de subtítulos CC

- Al desactivar los subtítulos CC de YouTube, se cancelan las traducciones pendientes de esa pestaña. Si falla una solicitud ya enviada, se omiten los reintentos y las alternativas. Al volver a activar CC, la precarga se reanuda en la posición actual.
- Con una transcripción completa, se traducen primero los próximos subtítulos 5 a 7 y luego se completan los anteriores que aún puedan mostrarse a tiempo.
- El modo gratuito automático usa Google Dictionary y después MyMemory. Firefox de escritorio también ofrece Bergamot y Qwen 1.5B experimental. YouTube, Twitch Live y Niconico tienen interruptores independientes.

[Notas de la versión](../releases/v0.68.18.md) · [Resultados de las pruebas](../TEST_CHECKLIST.md)

**v0.68.18** · Los subtítulos de IA en directo ajustan las vistas previas según la carga y subrayan cada cambio por separado.

**v0.68.12** · La guía se abre al instalar. Se ajustaron el espaciado y las sombras. Los subtítulos de IA llevan la etiqueta Beta.

**v0.68.11** · Contorno marrón más suave y menos comprobaciones del reproductor.

**v0.68.10** · Guía ilustrada sin conexión al terminar la configuración y menos comprobaciones en YouTube y Twitch.

**v0.68.9** · Elige entre fondo oscuro o texto blanco con contorno y sombra en YouTube y Twitch.

**v0.68.5** · Las frases que ocupan varias líneas se traducen completas. El texto en chino se divide según la puntuación y los límites de las palabras y aparece progresivamente.

**v0.68.2** · Los subtítulos especiales de YouTube conservan su posición y animación. La traducción aparece junto a cada bloque.

**v0.68.1** · Si los subtítulos de YouTube coinciden con el idioma de destino, se muestra una sola línea y se respetan los cortes de los subtítulos manuales. OpenCC convierte entre chino simplificado y tradicional en el navegador, incluso en pistas que solo indican «chino». No se envían solicitudes de traducción.

## v0.68.0 · IA

Al activar la IA, los subtítulos de YouTube se desactivan temporalmente y se restauran al detenerla. En vídeos bajo demanda se aprovecha el audio almacenado en búfer para preparar los subtítulos. En directo se actualizan al hablar.

En la pestaña IA, activa YouTube o Twitch en directo y pulsa IA en el reproductor. Ambos botones están ocultos de forma predeterminada.

[Windows · YTBI-Voice-Setup.exe](https://github.com/ErttyOuO/YT-bilingual-translator/raw/refs/heads/main/windows/YTBI-Voice-Setup.exe) · [Windows AI](../../windows/README.md)

En Windows x64 elige Lite (CPU, 2 GiB libres) o Lite Boost (NVIDIA, 4 GiB libres). Vuelve a ejecutar el instalador para cambiar de versión o eliminar los archivos locales. Desinstalar la extensión no los borra.

## Instalación de prueba en Firefox

1. Descarga o clona este repositorio.
2. Abre Firefox y visita `about:debugging#/runtime/this-firefox`.
3. Haz clic en **Load Temporary Add-on**.
4. Selecciona `manifest.json` en la raíz del proyecto.
5. Abre YouTube y activa los subtítulos.

## Flujo técnico

```text
Página de YouTube
→ content script crea la interfaz de subtítulos
→ page bridge lee player response y captionTracks
→ timedtext json3 se obtiene y analiza
→ se fusionan fragmentos de subtítulos automáticos
→ se pretraducen las próximas líneas por lote
→ background script traduce con caché y failover
→ se muestran subtítulos bilingües y tarjetas de palabras
```
