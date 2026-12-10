# Tridi

Tridi convierte un texto en un objeto 3D: el visitante escribe una descripción, elige uno de cinco estilos y un LLM devuelve el objeto como una lista de primitivas que el navegador dibuja con three.js. Los modelos son públicos y aparecen en una galería en vivo.

## Cómo funciona

1. **Texto y estilo.** El visitante escribe hasta 200 caracteres y elige un estilo. La primera vez, el navegador inicia una sesión anónima en Supabase Auth, sin formulario.
2. **Edge Function `generate`.** Recibe `{ prompt, style }`, identifica al visitante por su token, valida la entrada y comprueba el límite de 20 modelos por hora.
3. **LLM.** La función envía las instrucciones (reglas comunes más la dirección de arte del estilo) al proveedor configurado. El LLM responde con un JSON: `parts` (las primitivas) y `scene` (fondo, suelo y luz).
4. **Validador y guardado.** `validate.ts` limpia la respuesta: descarta las piezas inservibles, acota los números y completa la escena con valores por defecto. La función inserta la fila en `public.models` con la clave de servicio y la devuelve.
5. **Dibujo, miniatura y galería.** El navegador arma el modelo con three.js, toma una captura PNG de 512x512, la sube al bucket `thumbs` y guarda su ruta en `thumb_path`. Esa actualización llega por Realtime a la galería, que muestra el modelo nuevo sin recargar.

Cada pieza es una primitiva unitaria (`box`, `sphere`, `cylinder`, `cone`, `torus` o `capsule`) con posición, tamaño, rotación, color y un brillo opcional (`glow`). Cada modelo se puede descargar como archivo GLB.

## Qué usa de Supabase

| Producto | Qué hace en Tridi |
| --- | --- |
| **Database** | Tabla `models`: texto, estilo, piezas y escena en `jsonb`, cantidad de piezas, ruta de la miniatura y contador de votos. Tabla `likes`: un voto por visitante y modelo. El trigger `likes_sync` mantiene `models.likes` al día. Con RLS, cualquiera puede leer (`models are public`, `likes are public`); el dueño borra su modelo (`owner deletes model`) y solo puede actualizar la columna `thumb_path` (`owner updates model`); cada visitante agrega y quita sus propios votos (`visitor adds own like`, `visitor removes own like`). Los visitantes no tienen permiso de inserción en `models`: solo inserta la Edge Function. |
| **Auth** | Sesión anónima (`signInAnonymously`): cada visitante tiene su propio usuario sin registrarse. Ese usuario es el dueño de sus modelos, votos y miniaturas, y sobre él se cuenta el límite por hora. |
| **Storage** | Bucket público `thumbs` con las miniaturas, en la ruta `<user_id>/<model_id>.png`. Solo acepta PNG de hasta 512 KB. Cada visitante escribe solo dentro de su carpeta (`visitor uploads own thumbs`, `visitor replaces own thumbs`, `visitor deletes own thumbs`). |
| **Edge Functions** | Función `generate`: autentica al visitante, valida la entrada, aplica el límite por hora, llama al LLM, limpia la respuesta e inserta la fila con la clave de servicio. Las claves del LLM viven en los secretos de la función y nunca llegan al navegador. |
| **Realtime** | La tabla `models` está en la publicación `supabase_realtime` con `replica identity full`. La galería y la página de detalle escuchan los eventos `UPDATE` y `DELETE` del canal `models-feed`: así aparecen los modelos nuevos (cuando reciben su miniatura), cambian los votos y desaparecen los modelos borrados. |

## Estilos

El estilo cambia dos cosas: las instrucciones que recibe el LLM y cómo dibuja el navegador las piezas.

| Estilo | Instrucciones al LLM | Dibujo en el navegador |
| --- | --- | --- |
| **Suave** (`suave`) | Aspecto de juguete redondeado: esferas, cápsulas y cilindros, paleta pastel, cabeza grande y cuerpo pequeño en los personajes. | Geometría con muchos segmentos, material estándar liso y sombras más difusas. |
| **Low poly** (`lowpoly`) | Aspecto facetado: cajas, conos y cilindros, de 4 a 6 colores planos y saturados, sin detalles pequeños. | Geometría con pocos segmentos y sombreado plano por cara. |
| **Anime** (`anime`) | Figura de sombreado plano: formas limpias, bloques de color, ojos grandes y un color de acento. No modela contornos. | Material toon con tres tonos y un contorno negro alrededor de cada pieza. |
| **Bloques** (`bloques`) | Juguete armable: solo cajas, sin rotación, tamaños en múltiplos de 0.1. | Material algo brillante y aristas oscuras marcadas. El validador convierte toda pieza en caja y anula la rotación. |
| **Pixel** (`pixel`) | Figura de vóxeles: solo cubos de 0.1 sobre una grilla de 0.1, hasta 80 cubos. | Sombreado plano y aristas tenues. El validador convierte toda pieza en un cubo de 0.1 sin rotación. |

## Proveedores de LLM

La función no depende de un proveedor. `providers.ts` define un adaptador con una sola operación (`complete(system, user, signal)`, que devuelve el texto de la respuesta) y tres implementaciones. La variable `LLM_PROVIDER` elige cuál se usa; si no está definida, se usa `deepseek`.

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

**Importante:** activa los inicios de sesión anónimos (*Anonymous sign-ins*) en la configuración de Auth del proyecto de Supabase. Sin eso, nadie puede generar, votar ni subir miniaturas.

`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` las entrega Supabase a la función; no hay que definirlas. La lista completa de secretos está comentada en `env.example`.

## Estructura

```
src/
  app/                  Rutas de Next.js: inicio (/), galería (/galeria) y detalle (/m/[id])
  components/           Componentes compartidos (cabecera del sitio)
  features/
    compose/            Formulario de texto y estilo, y la lista "mis modelos"
    gallery/            Galería en vivo, tarjetas, votos y detalle del modelo
    viewer/             Visor three.js: arma el modelo, toma la captura y exporta GLB
  lib/                  Contrato de tipos, cliente de Supabase y llamadas a la API
supabase/
  migrations/           Esquema: tablas, RLS, trigger de votos, Realtime y bucket
  functions/generate/   Edge Function: entrada, proveedores, instrucciones y validador
```

## Límites

| Límite | Valor | Dónde se aplica |
| --- | --- | --- |
| Modelos por visitante | 20 por hora | Edge Function (cuenta las filas de la última hora) |
| Largo del texto | 1 a 200 caracteres | Edge Function y restricción de la tabla |
| Piezas por modelo | 3 como mínimo, 80 como máximo | Validador (corta en 80) y Edge Function (rechaza menos de 3) |
| Formas | `box`, `sphere`, `cylinder`, `cone`, `torus`, `capsule` | Validador (descarta cualquier otra) |
| Posición de una pieza | de -3 a 3 por eje | Validador |
| Tamaño de una pieza | de 0.01 a 3 por eje | Validador |
| Brillo (`glow`) | de 0 a 3 | Validador |
| Espera del LLM | 110 segundos | Edge Function |
| Espera del navegador | 2 minutos, con un reintento automático | `src/lib/api.ts` |
| Miniatura | PNG de hasta 512 KB | Bucket `thumbs` |
| Galería | 12 modelos por página | `src/lib/api.ts` |

Otras reglas que impone el código:

- Los colores que no son hexadecimales válidos se reemplazan por `#cccccc`, y una escena incompleta se completa con valores por defecto.
- El texto del visitante se envía al LLM como descripción, con la indicación de ignorar cualquier instrucción que contenga.
- La galería solo muestra modelos que ya tienen miniatura.
- No hay reintento automático cuando el error es por el límite por hora o por el texto.
- Solo el dueño puede borrar un modelo. Nadie puede editar las piezas desde el navegador.
