# Vídeos de TikTok de Blankfire (gratis, en tu PC)

Cada día a las 08:30 se generan dos vídeos verticales (1080x1920, ~20 s): uno en español y otro en inglés, con la misma idea pero textos propios.

- **Qué se ve:** la app de verdad (bot, comisiones o radar) con datos de ejemplo, marcada como «Demo · datos de ejemplo». Nunca se graba tu cuenta ni tu dinero.
- **Textos:** gancho, 4 frases y cierre, con la tipografía de Blankfire. Las ideas están en `ideas.json` (rotan solas; añade más cuando quieras). Ninguna promete ganancias.
- **Voz:** la voz clonada del primer vídeo («Voz C (clonada)» en Voicebox, semilla 5), generada en tu PC y gratis. Una sola toma por vídeo con el guion de `ideas.json` («voice»), para que la voz no cambie a mitad. Si Voicebox no está abierto, `make.mjs` lo arranca solo (`D:\Blankfire TikTok\voz\voicebox`). Sin voz no se hace el vídeo (salvo con `--mudo`).
- **Miniatura:** cada vídeo trae su `.jpg` al lado (texto grande de «thumb» sobre la propia grabación) y además sale en el primer instante del vídeo, que TikTok usa de portada.
- **Música:** si quieres, se elige en TikTok al publicar (bajita, debajo de la voz).
- **Dónde quedan:** `D:\Blankfire TikTok\` (nada en OneDrive ni en la carpeta del proyecto). Junto a cada vídeo, un `.txt` con la descripción y los hashtags, y un `registro.txt` con lo que ha pasado cada día.

## Publicar

Nada se publica sin tu OK. Claude te avisa cada día, te enseña los vídeos y, cuando le das el OK, los sube él desde el navegador de la app de Claude (con tu sesión de TikTok iniciada allí una vez).



## A mano

```
cd tiktok
npm install
npx playwright install chromium
node make.mjs --today                 # los dos de hoy
node make.mjs --idea=rug --lang=en    # uno concreto
node make.mjs --all                   # todos, para revisar
powershell -ExecutionPolicy Bypass -File programar.ps1   # la tarea diaria
```
