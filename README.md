# Blankfire

**Paper trading de memecoins dentro de [Padre](https://trade.padre.gg) (Terminal).** Practica tus trades con SOL ficticio, con los mismos precios, comisiones y slippage que en real, antes de arriesgar tu dinero.

Extensión para Opera GX y Chrome (Manifest V3). Español e inglés.

![Blankfire: el panel dentro de Padre y la ventana del icono](docs/captura.png)

## Qué hace

- **Panel dentro de Padre** que detecta el token que estás viendo y te deja comprar y vender con SOL ficticio.
- **Simulación realista**: comisión de Padre más la del pool (curva de pump.fun o PumpSwap/Raydium), priority fee (también si la orden falla), slippage calculado con la curva real de pump.fun o la liquidez del pool, retraso de ejecución y rechazo de precios congelados.
- **Stop, Take y stop dinámico** que se ejecutan solos, aunque cierres la pestaña, y **órdenes límite** («compra si baja a…»).
- **Chequeo de monedas**: lee lo que Padre ya enseña (top 10 holders, dev, snipers que siguen dentro, insiders, bundles, liquidez y autoridades del token) y lo marca en verde, ámbar o rojo con el porqué. Etiqueta cada tarjeta de Trenches con «Bien / Ojo / Evitar» y guarda el resultado al comprar para que la revisión avise si entraste en una moneda peligrosa. Umbrales en `lib/screen.js`, con rigor prudente, normal o arriesgado.
- **Radar** (`radar/`, `lib/radar.js`): temas de moda (palabras repetidas entre las monedas que salen, comparadas con hace 1 h), ballenas en directo (últimas 300 operaciones del pool en GeckoTerminal, solo en la beta gratis) y wallets que sigues con historial de Helius (clave del usuario, permiso opcional `mainnet.helius-rpc.com`): patrón de entrada, aguante y acierto. El bot usa las compras recientes de esas wallets.
- **Bot de práctica que aprende solo**: busca monedas, las debate entre 12 cerebros, compra, vigila y vende con SOL de práctica, y se corrige con sus aciertos y errores. Todo el detalle en [El bot](#el-bot).
- **Copiloto y dinero real** (opcional, fase 5): avisos de compra y venta del bot para que operes tú y, si lo activas, una wallet propia del bot con límites duros. Ver [Dinero real](#dinero-real).
- **Dónde pierdes** (`lib/diag.js`): resultados por tramo de market cap al entrar, franja horaria, tiempo aguantando y re-entradas en la misma moneda, con conclusiones solo cuando hay muestra suficiente.
- **Repetición** (`replay/`, `lib/replay.js`): juega una operación vela a vela con el futuro tapado (1x, 2x, 5x) y luego prueba entradas en cualquier vela con tu stop y objetivo, comisiones incluidas. Velas de GeckoTerminal solo en la beta gratis; con el Pro de pago, los precios que guarda Blankfire.
- **Avisos por Telegram** (permiso opcional `api.telegram.org`, token guardado con las claves) y **comparación de ritmos** con las velas de las últimas 6 h (`lib/backtest.js`).
- **Escudo anti-rug**: busca copias de monedas anteriores en DexScreener (y no marca a la que va ganando), lee las velas de 1 minuto de GeckoTerminal (velas de rug, pump & dump, caída desde el máximo, volumen de bots), cuenta las monedas del dev, las wallets recién creadas y los holders para su market cap, y da una nota de 0 a 100. En modo estricto, antes de comprar una moneda en rojo te enseña los motivos y pide confirmar (`lib/shield.js`).
- **Optimizar Padre con un clic**: un botón (en el panel y en Ajustes del popup) pone en tu cuenta de Padre P1 para nuevos pares (prio 0,001 · tip 0,001 · slippage 25/40 %), P2 para graduados (0,0005 · 0,001 · 12/25 %) y P3 para salidas urgentes, con MEV «Secure», y deja visibles en Trenches los datos del chequeo. Pide confirmación, guarda copia y se puede deshacer (`content/padre-setup.js`).
- **Comisiones reales**: 1 % de Padre + la «Tax» que Padre enseña en cada token; si no se ve, se estima (1,25 % en la curva de pump.fun, de 1,25 % a 0,30 % en PumpSwap por tramos de market cap en SOL, 0,25 % en Raydium). Prioridad y tip de Jito se cobran en cada transacción; con MEV protegido una orden fallida no cuesta nada.
- **Ajustes recomendados** según el tipo de token: nuevo par (en la curva de pump.fun) o graduado, explicando el porqué.
- **Diario de trading**: notas de por qué entras y sales, «¿seguiste tu plan?» y etiquetas (FOMO, venganza, con prisa…).
- **Estadísticas**: acierto, profit factor, plan vs. impulso, rachas, costes y un consejo automático.
- **Disciplina**: límite de pérdida diaria que bloquea las compras hasta el día siguiente.
- **Recorridos guiados** del panel y de la ventana, con pasos «Pruébalo» y una compra y venta guiadas que enseñan lo que se llevan las comisiones.
- **Blankfire Pro**:
  - **Qué pasó después**: gráfica del precio desde 20 min antes de entrar hasta 60 min después de vender, con el máximo y el mínimo tras tu venta y cuánto SOL te dejaste (o te ahorraste).
  - **Errores del trade** detectados al momento con reglas claras: entrar persiguiendo la subida, sin stop, posición demasiado grande, vender pronto, stop demasiado ajustado, devolver la ganancia, comisiones, trade de venganza…
  - **Análisis con IA** (Google Gemini): nota de la ejecución, fallos, lo que hiciste bien y una lección para el próximo trade.
- Precios de **DexScreener** y **Jupiter** (para tokens recién creados), con **GeckoTerminal** de respaldo si Jupiter empieza a pedir clave. En Ajustes hay una guía de 4 pasos para conseguir la clave gratuita de Jupiter (developers.jup.ag/portal) y se comprueba al guardarla. No toca tu wallet ni tu cuenta de Padre.

- **Conectar Phantom a Padre**: en Ajustes hay una guía de 6 pasos para instalar Phantom en Opera GX (o Chrome), crear la wallet, entrar en trade.padre.gg y depositar SOL, con avisos de seguridad. Blankfire nunca necesita tu wallet.

## El bot

El bot de práctica (`bot/`, `lib/bot.js`, motor en `background.js`) opera solo con un saldo de SOL de práctica propio: no toca tu cuenta de Blankfire ni ninguna wallet. Al abrirlo por primera vez sale un **recorrido guiado** que ilumina cada parte de la pantalla (botón «Recorrido» para repetirlo).

### Cómo decide

1. **Busca** monedas de Solana entre las más activas en 5 min y 1 h y las recién creadas (GeckoTerminal), y las tomadas por la comunidad, con perfil o con promoción (DexScreener).
2. **Restricciones**: descansa tras 3 pérdidas seguidas, si SOL cae un 3 % en una hora o en las horas en que el propio bot pierde.
3. **Filtros**: liquidez (60.000 $ por defecto: por debajo, las comisiones se comen la operación), market cap, edad, volumen, operaciones, subida máxima en 1 h, redes sociales e informe de RugCheck.
4. **Investiga a fondo** las 4 mejores (escudo anti-rug + informe completo de RugCheck: historial del creador, insiders, holders).
5. **Cerebros** (cada uno mira una cosa y da su nota):

| Cerebro | Qué hace |
|---|---|
| Buscador | De dónde salió la moneda y en qué puesto quedó |
| Seguridad | Permisos del token, reparto de holders, insiders y creador; veta si el creador ha hundido 5 o más monedas |
| Estructura | Volumen frente a liquidez, presión compradora y fase |
| Dinero inteligente | Quién compra y con qué prisa (incluidas las wallets que sigues) |
| Tendencias | Momento del precio |
| Indicadores | RSI 14, EMA 9/21, volumen y distancia al máximo en velas de 1 min |
| Sesgo del mercado | Ánimo del día (SOL, cuántas monedas suben, últimas operaciones): sube o baja el listón |
| Debate | Un toro y un oso discuten la moneda; el oso puede vetarla |
| Tamaño | Cuánto comprar: saldo, convicción, urgencia y como mucho el 1 % de la liquidez |
| Ruta | Simula la compra en Jupiter y descarta si mueve el precio más de un 3 % |
| **Guardián** | Con la moneda abierta vigila su liquidez: si cae un 40 % desde la entrada, vende sin esperar al stop |
| **Sombra** | Sigue sin dinero las monedas que descarta, con las mismas salidas, para saber si acertó al descartarlas |

6. **Nota final** = 35 % dinero inteligente + 25 % tendencias + 40 % debate, más lo aprendido. Compra si supera el listón del ritmo y nadie veta, **con el precio fresco de Jupiter**: si se ha movido más de un 6 % desde DexScreener, no compra (llegaría tarde).
7. **Vende** por stop, objetivo, stop que sigue al precio, protección de lo ganado, tiempo sin moverse o el Guardián. Freno: si la sesión pierde un 25 %, vende todo y se para.

| Ritmo | Busca cada | Vigila cada | Stop | Objetivo | Máx. abiertas | Aguanta |
|---|---|---|---|---|---|---|
| Prudente | 2 min | 30 s | −7 % | +40 % | 2 | 45 min |
| Equilibrado | 1 min | 15 s | −7 % | +25 % | 2 | 20 min |
| Rápido | 20 s | 5 s | −6 % | +12 % | 3 | 8 min |

En Opera nunca va más rápido que cada 30 s; en la app de escritorio, sí.

### Cómo aprende

- **De sus operaciones** (`learnModel`, `learnAdjust`): compara ganadoras y perdedoras por cada cerebro y dato de la moneda, y sube o baja la nota de las monedas parecidas. Prudente a propósito: confianza = operaciones ÷ (operaciones + 60), cada señal como mucho ±0,04 y en total entre −0,20 y +0,15. Empieza a corregirse a partir de 12 operaciones.
- **El listón**: si sus compras con la nota más justa pierden, exige más (hasta +0,08).
- **Las fuentes**: las que le salen mal (por ejemplo, las promocionadas) pesan menos.
- **Memoria de errores**: no repite en 6 h una moneda que le hizo perder por stop y resta nota a los creadores que ya le hicieron perder.
- **Las salidas** (`learnedExitCfg`): si muchas perdedoras llegaron a ir ganando un 5 %, sigue el precio antes; si las que vende por tiempo pierden, sale antes. Solo se vuelven más prudentes, nunca más arriesgadas.
- **Lo que descarta** (cerebro Sombra): el doble de datos sin arriesgar nada.
- **Entrenar** (botón junto a «Arrancar práctica»): opera mucho y rápido para aprender antes (cada 12 s en escritorio, hasta 5 a la vez, entradas del 8 %, salidas cortas y listón bajo para explorar). Los vetos de seguridad siguen. No cuenta para el dinero real, no se copia nunca y no entra en «Cómo le va de verdad».
- **En segundo plano** (solo app de escritorio): sin sesión en marcha, un observador busca cada 90 s y sigue monedas sin dinero, **sin comprar nunca**, para que el bot llegue entrenado. Se puede apagar.
- Todo se apaga con el interruptor de «Lo que ha aprendido»; lo aprendido se conserva.

### Lo que ves

«Ahora mismo» (qué hace y cuánto falta para la próxima búsqueda), gráfico del valor de la sesión con cada compra y venta, embudo y mapa de cerebros de la última decisión, registro con el motivo de cada decisión, posiciones con su zona de stop y objetivo, **Cómo le va de verdad** (resultado medio por operación con comisiones, aciertos, por qué vendió y cuántas operaciones faltan para 100, la muestra a partir de la cual dejaría de ser suerte), **Qué cerebros aciertan**, **Lo que ha aprendido** y **Lo que descartó**.

> Los cerebros son reglas escritas a mano sobre datos públicos, no una IA. Ganar en práctica no demuestra ventaja real: fíate solo del resultado medio por operación, con comisiones, a partir de unas 100 operaciones normales (sin entrenamiento).

## Dinero real

- **Copiloto**: se desbloquea con 20 operaciones de práctica normales y en positivo tras comisiones (el entrenamiento no cuenta). Avisa de cada compra y venta del bot con tamaño, slippage y stop; operas tú en Padre.
- **Modo automático** (`lib/solana.js`, `lib/vault.js`, `lib/vendor/ed25519.js`): wallet propia del bot generada en la extensión; clave cifrada con AES-256-GCM + PBKDF2-SHA256 (600.000 rondas) y descifrada solo en memoria de sesión; compras y ventas por Jupiter firmadas localmente; RPC por Helius con la clave del usuario; retiradas solo a la dirección fijada; límites duros, freno diario y pánico. Antes de cada envío ensaya la transacción y la bloquea si sacaría más SOL del previsto. Nada de esto se enciende solo.

## App de escritorio

Carpeta `desktop/`: Electron que carga el mismo `Fogueo/background.js` con un shim de `chrome.*` (`desktop/shim.mjs`). Ventajas frente a Opera: el bot va más rápido, sigue funcionando con el navegador cerrado, aprende en segundo plano y se queda en la bandeja («Arrancar con Windows» desde su menú). La clave abierta nunca sale del proceso principal.

1. `cd desktop` → `npm install` (crea además `Blankfire.exe`, una copia de Electron con el nombre y el icono de Blankfire).
2. Crea un acceso directo a `desktop\node_modules\electron\dist\Blankfire.exe` con el argumento `"<ruta>\desktop"`.

Es normal ver 4 procesos «Blankfire» en el Administrador de tareas (principal, ventana, GPU y red) que suman unos 100–150 MB y casi nada de CPU.

## Instalar (sin empaquetar)

1. Descarga o clona este repositorio.
2. En Opera GX escribe `opera://extensions` en la barra de direcciones (en Chrome, `chrome://extensions`).
3. Activa el **Modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y elige la carpeta `Fogueo`.
5. Abre un token en [trade.padre.gg](https://trade.padre.gg): el panel aparece solo. <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> lo muestra u oculta.

> La carpeta se llama `Fogueo` (el nombre original del proyecto) a propósito: el navegador identifica la extensión por su ruta, y cambiarla borraría tu cuenta de práctica.

## Actualizar

Cuando se publica una versión nueva aquí, Blankfire te avisa solo: sale una tarjeta en el panel de Padre y en la ventana del icono, y una notificación del sistema. Para actualizar:

1. Haz doble clic en **`actualizar.bat`** (en la carpeta del proyecto). Descarga la versión nueva con Git. Si no usas Git, descarga el [ZIP](https://github.com/lucasusamentiaga/blankfire/archive/refs/heads/main.zip) y reemplaza la carpeta `Fogueo`.
2. Pulsa **Recargar Blankfire** en la tarjeta. La extensión se recarga y Padre se refresca solo. Tu cuenta, posiciones y ajustes se quedan.

En **Ajustes** de la ventana ves tu versión y puedes buscar actualizaciones a mano. Las novedades de cada versión están en [`updates.json`](updates.json).

## Blankfire Pro

«Qué pasó después» y los errores del trade se calculan en tu navegador. El **análisis con IA** pasa por un pequeño servidor de Blankfire ([`server/`](server)), por dos motivos:

- **Legal:** las condiciones de la API de Gemini solo permiten el nivel **de pago** cuando la app se ofrece a usuarios del Espacio Económico Europeo, Suiza o Reino Unido, y la API es para desarrolladores, no para que cada consumidor use su clave. Así que la clave es una sola, la del autor, con facturación activada, y nunca sale del servidor.
- **Candado real:** el servidor comprueba la licencia en Lemon Squeezy antes de cada análisis y pone topes diarios (por licencia y en total) para que el gasto no se dispare. Cada análisis con Gemini Flash-Lite cuesta del orden de una décima de céntimo.

La IA se enciende y se apaga desde aquí mismo, sin publicar versión: en [`updates.json`](updates.json), `"features": { "ai": true }`. Las extensiones lo leen en unas horas. Mientras esté apagada, sale como «Pronto».

> **Saldo de Gemini:** la API de pago de Gemini funciona con **prepago** (mínimo 5 $). Sin saldo, el servidor responde «IA en pausa». Carga el saldo en [AI Studio → Billing](https://aistudio.google.com/billing) antes de encender la IA, y deja desactivada la recarga automática si no quieres cobros sin avisar.

### Donaciones (Ko-fi): la meta que enciende la IA

La extensión muestra una barra «Ayuda a encender el análisis con IA» con lo recaudado en Ko-fi frente a la meta (50 € por defecto). Se actualiza sola: Ko-fi avisa al servidor de Blankfire en cada donación ([`server/supabase/functions/blankfire-kofi`](server/supabase/functions/blankfire-kofi/index.ts)), que guarda solo el importe (ni nombres ni emails).

1. Crea tu página en [ko-fi.com](https://ko-fi.com) (las donaciones no tienen comisión de Ko-fi, solo la de PayPal/Stripe).
2. En Ko-fi → **Settings → API → Webhooks**, pon como URL: `https://ntsjdliklscfbtczmuux.supabase.co/functions/v1/blankfire-kofi`
3. Copia el **Verification Token** de esa misma página y guárdalo en Supabase → Edge Functions → Secrets como `KOFI_TOKEN`.
4. Pon tu enlace de Ko-fi en `SUPPORT.kofiUrl` de [`Fogueo/lib/pro.js`](Fogueo/lib/pro.js).
5. Al llegar a la meta: carga saldo en Gemini y pon `"ai": true` en `updates.json`.

Con el Pro de pago, la gráfica de «Qué pasó después» usa solo el seguimiento propio de Blankfire (precios de DexScreener, cuya API permite uso comercial). Las velas de GeckoTerminal solo se usan en la beta gratuita, porque su API sin clave no incluye licencia comercial.

### Activar la IA (para el autor)

1. Crea un proyecto en [Google Cloud](https://console.cloud.google.com) solo para Blankfire, **activa la facturación** y pon una alerta de presupuesto (p. ej. 5 €/mes).
2. En [AI Studio](https://aistudio.google.com/apikey) crea una clave de API dentro de ese proyecto.
3. En Supabase (un proyecto aparte de tus otras apps es lo más limpio): **SQL Editor** → pega y ejecuta [`server/supabase/blankfire.sql`](server/supabase/blankfire.sql).
4. **Edge Functions** → crea la función `blankfire-ai` con el código de [`server/supabase/functions/blankfire-ai/index.ts`](server/supabase/functions/blankfire-ai/index.ts) y **desactiva «Verify JWT»** (la función hace su propia comprobación).
5. **Edge Functions → Secrets**: añade `BLANKFIRE_GEMINI_KEY` con la clave del paso 2 (y, cuando cobres, `BLANKFIRE_STORE_ID` y `BLANKFIRE_PRODUCT_ID`).
6. Pon la URL de la función en `aiUrl` de [`Fogueo/lib/pro.js`](Fogueo/lib/pro.js) y publica.

### Cobrar el Pro (para el autor)

Mientras `PRO_CONFIG.checkoutUrl` esté vacío, el Pro funciona gratis para todos como **beta** (con la IA limitada a 5 análisis al día por navegador). Para cobrar con [Lemon Squeezy](https://www.lemonsqueezy.com) (de Stripe), que actúa como **vendedor** (*merchant of record*): cobra, factura, gestiona el IVA de cada país y los reembolsos.

1. Crea tu cuenta y tu tienda en Lemon Squeezy y completa la activación (datos para cobrar).
2. Crea un producto «Blankfire Pro» con su precio (pago único o suscripción).
3. En el producto, activa **License keys** y pon un límite de activaciones (p. ej. 2 navegadores).
4. Enlaza en la tienda los [Términos](docs/terminos.md) y la [Privacidad](docs/privacidad.md), después de completar en ellos tu NIF y tu email de contacto.
5. Publica el producto y copia su enlace de compra (**Share**), el número de tu tienda y el del producto.
6. Rellena `checkoutUrl`, `storeId` y `productId` en `Fogueo/lib/pro.js`, y los mismos números en los secretos del servidor.

La extensión activa la licencia con la License API pública de Lemon Squeezy y la vuelve a comprobar cada 3 días (sin conexión sigue valiendo 14). Como el código es abierto, alguien podría saltarse esa comprobación en su copia, pero no conseguiría análisis con IA: eso lo decide el servidor.

> **Antes de la primera venta:** en España, cobrar por un producto de forma continuada suele exigir el alta en Hacienda (modelo 036/037) y, según la habitualidad, en autónomos (RETA). Consúltalo con una asesoría.

## Estructura

```
Fogueo/              La extensión
  manifest.json
  background.js      Service worker: cuenta, precios, simulación, TP/SL y órdenes
  content/           Panel dentro de Padre (Shadow DOM), recorrido guiado y etiquetas de Trenches (scan.js)
  popup/             Ventana del icono: cartera, historial, estadísticas y ajustes
  bot/               Pantalla del bot de práctica y su recorrido guiado (tour.js)
  lib/               Lógica compartida (simulación, bot y aprendizaje en bot.js, formato, Pro) e idiomas
  _locales/          Nombre y descripción en español e inglés
updates.json         Novedades de cada versión (las enseña el aviso de actualización)
actualizar.bat       Descarga la última versión con Git
Marca Blankfire/     Lámina de la marca, filosofía visual y fuentes para regenerar los iconos
server/              Servidor del análisis con IA (Supabase Edge Function + SQL)
docs/                Términos de uso y política de privacidad
desktop/             App de escritorio (Electron) con el mismo motor
tiktok/              Vídeos de TikTok de la marca (guion, voz clonada, subtítulos karaoke, portada)
tests/               Pruebas de extremo a extremo con Playwright
```

## Pruebas

```bash
cd tests
npm install
npx playwright install chromium
PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS=1 npm test
```

`core.test.mjs` comprueba los cálculos (simulación, curva de pump.fun, formatos y estadísticas) sin navegador. El resto carga la extensión en Chromium, simula las APIs de precios y Padre, y comprueba compras y ventas parciales, recuperar lo invertido, TP/SL, stop dinámico, órdenes límite, límite diario, recorridos en distintas situaciones, casos visuales extremos e idiomas. Las del bot (`t39`, `t47`–`t59`) prueban cada cerebro, el aprendizaje, el entrenamiento, la Sombra, el Guardián, el modo en segundo plano, la app de escritorio (`t49`, con `xvfb-run` en Linux) y sesiones largas con mercado simulado (`t50`).

## Marca

Llama con un vacío circular: fuego sin pólvora. La lámina muestra su construcción, los tamaños del icono y la paleta; en `Marca Blankfire/` están la filosofía visual y los archivos para regenerarla.

![Lámina de la marca Blankfire](Marca%20Blankfire/blankfire-lamina.png)

## Tipografías

Todas son libres (SIL Open Font License 1.1) y van incluidas en `Fogueo/fonts/` junto a sus licencias:

- **Outfit ExtraBold**: la marca, los títulos y las cifras grandes.
- **Barlow** y **Barlow Semi Condensed**: el texto y los números del resto de la interfaz.

## Autor

Hecho por **Lucas Usamentiaga**.

- GitHub: [@lucasusamentiaga](https://github.com/lucasusamentiaga)
- Instagram: [@lucasuazz_](https://www.instagram.com/lucasuazz_/)

## Aviso

Blankfire es una herramienta de práctica, solo para mayores de 18 años. Los resultados son una aproximación: en real, la ejecución puede ser peor en tokens muy nuevos o con poca liquidez. Nada de esto es asesoramiento financiero. Blankfire no está afiliado a Padre, pump.fun, Jupiter, DexScreener, GeckoTerminal ni Google. [Términos](docs/terminos.md) · [Privacidad](docs/privacidad.md)
