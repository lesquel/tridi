# Tridi

Tridi convierte un texto o una foto en un objeto 3D: el visitante escribe una descripción (o sube una imagen de referencia), elige uno de seis estilos y un LLM devuelve el objeto como una lista de primitivas que el navegador dibuja con three.js. Quien tiene cuenta puede publicar sus modelos en una galería en vivo y votar.

**Sitio en vivo:** https://tridi-zeta.vercel.app

## Cómo funciona

1. **Texto, foto y estilo.** El visitante escribe hasta 200 caracteres, puede adjuntar una foto de referencia y elige un estilo. La primera vez, el navegador inicia una sesión anónima en Supabase Auth, sin formulario.
2. **Edge Function `generate`.** Recibe `{ prompt, style, image? }`, identifica al visitante por su token, valida la entrada, aplica el filtro de palabras y comprueba el límite de 20 intentos por hora.
3. **LLM.** La función envía las instrucciones (reglas comunes más la dirección de arte del estilo) al proveedor configurado, junto con la foto si la hay. El LLM responde con un JSON: `parts` (las primitivas), `scene` (fondo, suelo y luz) y `description` (una frase en español que describe el objeto).
4. **Validador y guardado.** `validate.ts` limpia la respuesta: descarta las piezas inservibles, acota los números, completa la escena con valores por defecto y recorta la descripción. La función inserta la fila en `public.models` con la clave de servicio y la devuelve.
5. **Dibujo y miniatura.** El navegador arma el modelo con three.js, toma una captura PNG de 512x512, la sube al bucket `thumbs` y guarda su ruta en `thumb_path`.
6. **Publicación.** El modelo nace sin publicar (`published = false`). El dueño decide si lo comparte en la galería, y para eso necesita una cuenta. El cambio llega por Realtime a la galería, que lo muestra sin recargar.

Cada pieza es una primitiva unitaria (`box`, `sphere`, `cylinder`, `cone`, `torus` o `capsule`) con posición, tamaño, rotación, color y un brillo opcional (`glow`).

### Imagen a 3D

La foto es opcional y puede ir sola, sin texto (el modelo se guarda entonces con el texto `Objeto de la imagen`). El navegador acepta JPG, PNG o WebP de hasta 15 MB, la reduce a 512 píxeles en su lado mayor y la envía como JPEG en base64. La Edge Function la pasa al LLM y nada más: no se guarda ni se registra. Las instrucciones piden reproducir la silueta, las proporciones y los colores principales, e ignorar el fondo y cualquier texto que aparezca dentro de la imagen.

### Cuentas

La sesión anónima se puede convertir en una cuenta con correo y contraseña (`updateUser`) o con GitHub (`linkIdentity`). El usuario es el mismo, así que conserva sus modelos y miniaturas. También se puede entrar a una cuenta existente. La página `/cuenta` permite cambiar el nombre visible y la contraseña, y cerrar la sesión.

Sin cuenta se puede generar, ver y descargar. Publicar en la galería y votar requieren cuenta.

### Galería

Muestra solo los modelos publicados, con búsqueda por texto (sobre el texto original y la descripción), filtro por estilo y orden por recientes o por más votados. La búsqueda, el filtro y el orden quedan en la URL (`?q=&estilo=&orden=`), de modo que el enlace se puede compartir. Los modelos recién publicados, los cambios de votos y los borrados aparecen en vivo.

### Visor

- **Cambio de estilo al instante:** el selector "Ver como" vuelve a dibujar el modelo en pantalla con otro estilo, sin llamar al LLM.
- **Animaciones:** Quieto, Girar, Flotar, Rebotar, Saltar y Bailar.
- **Exportación:** cada modelo se puede descargar como archivo GLB.

## Qué usa de Supabase

| Producto | Qué hace en Tridi |
| --- | --- |
| **Database** | Tabla `models`: texto, descripción, estilo, piezas y escena en `jsonb`, cantidad de piezas, ruta de la miniatura, `published` y contador de votos. Tabla `likes`: un voto por usuario y modelo; el trigger `likes_sync` mantiene `models.likes` al día. Tabla `generations`: una fila por intento de generación, para el límite por hora. Políticas RLS de `models`: lectura para todos (`models are public`); el dueño borra su modelo (`owner deletes model`) y solo puede actualizar las columnas `thumb_path` y `published` (`owner updates model`, que además impide poner `published = true` con una sesión anónima). Políticas de `likes`: lectura para todos (`likes are public`); solo un usuario con cuenta agrega su voto (`account adds own like`) y cada usuario quita el suyo (`visitor removes own like`). `generations` tiene RLS activo y ningún permiso para los visitantes: solo la lee y escribe la clave de servicio. Los visitantes no tienen permiso de inserción en `models`: solo inserta la Edge Function. |
| **Auth** | Sesión anónima (`signInAnonymously`): cada visitante tiene su propio usuario sin registrarse. Ese usuario se puede convertir en cuenta con correo y contraseña o con GitHub, sin perder sus modelos. Sobre él se cuenta el límite por hora, y el dato `is_anonymous` del token decide quién puede publicar y votar. |
| **Storage** | Bucket público `thumbs` con las miniaturas, en la ruta `<user_id>/<model_id>.png`. Solo acepta PNG de hasta 512 KB. Cada usuario escribe solo dentro de su carpeta (`visitor uploads own thumbs`, `visitor replaces own thumbs`, `visitor deletes own thumbs`, `visitor reads own thumbs`). La restricción `models_thumb_path_own` obliga a que `thumb_path` apunte al archivo del propio dueño para ese modelo. |
| **Edge Functions** | Función `generate`: autentica al visitante, valida el texto y la imagen, aplica el filtro de palabras y el límite por hora, llama al LLM, limpia la respuesta e inserta la fila con la clave de servicio. Las claves del LLM viven en los secretos de la función y nunca llegan al navegador. |
| **Realtime** | La tabla `models` está en la publicación `supabase_realtime` con `replica identity full`. La galería y la página de detalle escuchan los eventos `UPDATE` y `DELETE` en un canal `models-feed-<id>`: así aparecen los modelos recién publicados, cambian los votos y desaparecen los modelos borrados o retirados de la galería. |

## Estilos

El estilo cambia dos cosas: las instrucciones que recibe el LLM y cómo dibuja el navegador las piezas.

| Estilo | Instrucciones al LLM | Dibujo en el navegador |
| --- | --- | --- |
| **Suave** (`suave`) | Aspecto de juguete redondeado: esferas, cápsulas y cilindros, paleta pastel, cabeza grande y cuerpo pequeño en los personajes. | Geometría con muchos segmentos, material estándar liso y sombras más difusas. |
| **Low poly** (`lowpoly`) | Aspecto facetado: cajas, conos y cilindros, de 4 a 6 colores planos y saturados, sin detalles pequeños. | Geometría con pocos segmentos y sombreado plano por cara. |
| **Anime** (`anime`) | Figura de sombreado plano: formas limpias, bloques de color, ojos grandes y un color de acento. No modela contornos. | Material toon con tres tonos y un contorno negro alrededor de cada pieza. |
| **Bloques** (`bloques`) | Juguete armable: solo cajas, sin rotación, tamaños en múltiplos de 0.1. | Material algo brillante y aristas oscuras marcadas. El validador convierte toda pieza en caja y anula la rotación. |
| **Pixel** (`pixel`) | Figura de vóxeles: solo cubos de 0.1 sobre una grilla de 0.1, hasta 80 cubos. | Sombreado plano y aristas tenues. El validador convierte toda pieza en un cubo de 0.1 sin rotación. |
| **Arcilla** (`arcilla`) | Figura de arcilla modelada a mano: de 15 a 45 piezas redondeadas que se solapan con holgura, sin piezas delgadas, colores mate y sin `glow`. | Todas las piezas se funden en una sola malla (`src/features/viewer/clay.ts`): cada pieza es un campo de distancia, los campos se unen con un mínimo suave y la superficie se malla con surface nets; los colores se mezclan en las uniones. El validador sube el tamaño mínimo a 0.1 y anula el brillo. |

## Proveedores de LLM

La función no depende de un proveedor. `providers.ts` define un adaptador con una sola operación (`complete(system, user, signal, image?)`, que devuelve el texto de la respuesta) y tres implementaciones. La variable `LLM_PROVIDER` elige cuál se usa; si no está definida, se usa `deepseek`.

| `LLM_PROVIDER` | Variables obligatorias | Variables opcionales y valores por defecto |
| --- | --- | --- |
| `deepseek` (por defecto) | `DEEPSEEK_API_KEY` | `DEEPSEEK_MODEL` (por defecto `deepseek-flash`). `LLM_THINKING=off` desactiva el razonamiento; con cualquier otro valor queda activado. |
| `anthropic` | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL` (por defecto `claude-sonnet-5-5`). |
| `openai` | `OPENAI_MODEL` | `OPENAI_BASE_URL` (por defecto `https://api.openai.com/v1`). `OPENAI_API_KEY`: si falta, la petición se envía sin cabecera de autorización. |

`openai` funciona con cualquier servidor compatible con la API de OpenAI (`/chat/completions`), incluido uno local como Ollama: basta con apuntar `OPENAI_BASE_URL` a ese servidor y definir `OPENAI_MODEL`. La clave es opcional porque algunos servidores locales no la piden. El servidor debe ser accesible desde donde corre la Edge Function.

La respuesta se lee aunque llegue dentro de un bloque de código o con texto alrededor: se toma el contenido entre la primera `{` y la última `}`.

## Correr en local

Requisitos: Node.js y un proyecto de Supabase.

```bash
npm install

# Variables del navegador: copia el ejemplo y completa los dos valores
cp env.example .env.local

# Conectar el proyecto y crear tablas, políticas y bucket
npx supabase link --project-ref <ref-del-proyecto>
npx supabase db push

# Secretos de la Edge Function (ejemplo con el proveedor por defecto)
npx supabase secrets set LLM_PROVIDER=deepseek DEEPSEEK_API_KEY=<tu-clave>

# Publicar la función y levantar la app
npx supabase functions deploy generate
npm run dev
```

**Importante:** activa los inicios de sesión anónimos (*Anonymous sign-ins*) en la configuración de Auth del proyecto de Supabase. Sin eso, nadie puede generar ni subir miniaturas. Para las cuentas, activa también el proveedor de correo y, si quieres el acceso con GitHub, ese proveedor.

`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` las entrega Supabase a la función; no hay que definirlas. La lista completa de secretos está comentada en `env.example`.

## Estructura

```
src/
  app/                  Rutas de Next.js: inicio (/), galería (/galeria), detalle (/m/[id]) y cuenta (/cuenta)
  components/           Componentes compartidos (cabecera del sitio)
  features/
    account/            Página de cuenta: nombre visible, contraseña y cierre de sesión
    auth/               Botón de cuenta: crear cuenta, entrar y GitHub
    compose/            Formulario de texto, foto y estilo, y la lista "mis modelos"
    gallery/            Galería en vivo, búsqueda y filtros, tarjetas, votos y detalle del modelo
    viewer/             Visor three.js: arma el modelo, funde la arcilla, cambia de estilo, anima, toma la captura y exporta GLB
  lib/                  Contrato de tipos, cliente de Supabase y llamadas a la API
supabase/
  migrations/           Esquema: tablas, RLS, trigger de votos, Realtime, bucket, límite por hora, estilo arcilla y publicación
  functions/generate/   Edge Function: entrada, proveedores, instrucciones y validador
```

## Límites

| Límite | Valor | Dónde se aplica |
| --- | --- | --- |
| Intentos por usuario | 20 por hora | Edge Function (registra cada intento en `generations` y cuenta los de la última hora) |
| Largo del texto | hasta 200 caracteres; obligatorio si no hay foto | Edge Function y restricción de la tabla |
| Foto de referencia | JPG, PNG o WebP de hasta 15 MB; se reduce a 512 px de lado mayor | Navegador (`ImageInput.tsx`) |
| Foto enviada | data URL JPEG, PNG o WebP de hasta 400 000 caracteres | Edge Function |
| Piezas por modelo | 3 como mínimo, 80 como máximo | Validador (corta en 80) y Edge Function (rechaza menos de 3) |
| Formas | `box`, `sphere`, `cylinder`, `cone`, `torus`, `capsule` | Validador (descarta cualquier otra) |
| Posición de una pieza | de -3 a 3 por eje | Validador |
| Tamaño de una pieza | de 0.01 a 3 por eje (de 0.1 a 3 en `arcilla`) | Validador |
| Brillo (`glow`) | de 0 a 3 (siempre 0 en `arcilla`) | Validador |
| Descripción | 200 caracteres (300 en la tabla) | Validador y restricción de la tabla |
| Espera del LLM | 110 segundos | Edge Function |
| Espera del navegador | 2 minutos | `src/lib/api.ts` |
| Miniatura | PNG de hasta 512 KB | Bucket `thumbs` |
| Galería | 12 modelos por página; búsqueda de hasta 60 caracteres | `src/lib/api.ts` |
| Mis modelos | los 24 más recientes | `src/lib/api.ts` |

Otras reglas que impone el código:

- El límite por hora cuenta intentos, no modelos: las generaciones fallidas, las peticiones en paralelo y los modelos borrados también cuentan.
- Filtro de palabras: la Edge Function rechaza los textos con términos sexuales, violentos o de odio de una lista fija (en español e inglés, sin distinguir mayúsculas ni acentos).
- Los colores que no son hexadecimales válidos se reemplazan por `#cccccc`, y una escena incompleta se completa con valores por defecto.
- El texto del visitante se envía al LLM como descripción, con la indicación de ignorar cualquier instrucción que contenga.
- La galería solo muestra modelos publicados. La lectura de `models` es pública, así que un modelo sin publicar se puede abrir si se conoce su enlace.
- Publicar y votar requieren cuenta: lo comprueba el navegador y lo imponen las políticas RLS.
- Si la generación falla, el navegador reintenta una vez; no reintenta cuando el error es por el límite por hora, el texto, la imagen, la sesión o el tiempo de espera.
- Solo el dueño puede borrar un modelo. Nadie puede editar las piezas desde el navegador.
