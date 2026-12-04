# Fase 2 del asistente operativo

## Estado de partida

El repositorio principal conserva `main` en `d56b6ce34bd4a077e9e95f15ffa6cc5f66c16586`. La rama experimental ya incluía la corrección de alcoholemia en `3250f6a`, publicada también en la versión 2 del sitio experimental. La versión 3 de la función en Supabase conservaba dos orígenes de despliegue que faltaban en Git. La fase 2 los incorpora y añade el origen de GitHub Pages.

Supabase confirmó el proyecto activo, la organización en plan gratuito y una cuenta piloto confirmada y autorizada. Se mantiene Gemini 3.1 Flash-Lite. La modalidad del proyecto Google asociado a la clave almacenada requiere confirmación en Google AI Studio. El piloto no cambia la facturación ni contrata servicios.

## Recuperación y conversación

- El empaquetado usa el índice de casos que genera el mantenimiento habitual. Incorpora las 102 fichas validadas completas y las 24 categorías activas como destinos guiados. Los términos de las herramientas proceden de las entradas de búsqueda existentes.
- La recuperación léxica puntúa títulos, palabras clave y comprobaciones usando los hechos recientes y el historial. Devuelve hasta seis entradas dentro de un presupuesto de 36 000 caracteres. Si no encuentra candidatos, evita la llamada a Gemini. La búsqueda puede perder consultas con paráfrasis o vocabulario ausente del índice.
- El navegador conserva en memoria hasta seis intervenciones del usuario y las respuestas del asistente. Gemini recibe el historial acotado y la selección del índice en una sola petición. Puede señalar varios supuestos, pedir una comprobación concreta o indicar conocimiento insuficiente.
- La respuesta pública se construye con resultados, comprobaciones y advertencias literales de las entradas recuperadas. La pregunta usa la comprobación concreta que el modelo selecciona en la ficha. Las referencias salen de la ficha original y la Biblioteca. El servidor rechaza IDs ajenos a la recuperación y descarta texto libre del modelo. Los textos se muestran como orientación sujeta a los hechos y a la revisión de la ficha.
- Tras una selección condicional o guiada, se abre el módulo original. La lectura sencilla de alcoholemia se reconoce en el navegador y puede precargar la calculadora. Los flujos de VMP, Urbanismo, establecimientos y Seguridad Pública quedan accesibles desde sus categorías. Invocar resolutores individuales dentro del diálogo requiere definir y probar un contrato de hechos y confirmación por herramienta. Los flujos actuales conservan su ejecución en la interfaz.
- La función valida el token mediante Supabase Auth y exige metadatos de aplicación autorizados. Distingue la cuota de Gemini del límite breve por usuario e instancia. Los usuarios anteriores de Sites conservan el protocolo de consulta previo mientras se valida el nuevo alojamiento.

## Reconocimiento de materias en el piloto de GitHub

La interfaz experimental reconoce materias mediante los nombres de módulos y categorías, los títulos y palabras clave de las fichas validadas y el vocabulario de las herramientas. Las expresiones habituales y las siglas se mantienen en `data/assistant-topics.mjs`. Cada compilación actualiza también el vocabulario del índice que consume la función desde Pages.

Una materia reconocida sin hechos suficientes abre una pregunta sobre lo observado. Una expresión aplicable a varias materias pide concretar el contexto. Una consulta con hechos pasa por la función de recuperación y sus comprobaciones jurídicas. Si la función se abstiene y la materia está reconocida, la interfaz conserva esa materia y pide otro dato. El mensaje de falta de cobertura se usa cuando el turno queda sin materia aplicable ni respaldo de las fichas.

Las aclaraciones que se pueden resolver con el catálogo evitan el envío del texto al modelo. La interfaz comprueba la sesión y el permiso piloto en Supabase antes de mostrarlas. El flujo conserva el modelo configurado, la política de pago y los límites del backend. Los resultados jurídicos se siguen mostrando desde la función validada y las fichas originales.

## GitHub Pages experimental

La rama `main` del repositorio independiente `Trodebac143/base-operativa-policia-local-experimental` contiene la automatización de Pages. La plantilla está en `deploy/github-pages-experimental/.github/workflows/pages.yml`. El flujo toma la rama experimental pública, comprueba los datos y la suite, exporta la aplicación con el prefijo que devuelve GitHub Pages y publica un artefacto con la versión de origen. Se ejecuta al instalar o actualizar el workflow, cada seis horas y bajo demanda. El workflow usa `NEXT_PUBLIC_IA_SUPABASE_KEY` si se define como variable del repositorio. La copia instalada incluye la clave publicable como valor predeterminado. Las credenciales de Gemini permanecen en Supabase.

La compilación también publica el índice derivado en `asistente-catalogo.json`. La función lo obtiene únicamente desde la URL fija del Pages experimental, usa una caché de cinco minutos por instancia y conserva la copia empaquetada o la última copia válida ante un fallo. El flujo de actualización de código y contenido tiene una única rama de origen.

Tras la creación del repositorio por su propietario, se instaló el workflow con la clave publicable. La conexión de GitHub permite publicar código y devuelve 403 al habilitar Pages desde la API. El origen permanece configurado para cuando Pages esté activo. CORS ya permite `https://trodebac143.github.io`, que es el origen compartido por ambas aplicaciones. La autorización se comprueba por cuenta en cada consulta.

## Auditoría

| Supuesto ficticio | Flujo anterior | Flujo de fase 2 |
| --- | --- | --- |
| ITV vencida | Envía 102 encabezados y devuelve coincidencias o una pregunta de la lista fija. | El recuperador encontró cuatro entradas en la frase de prueba y conservó las comprobaciones y fuentes originales. |
| ITV y seguro concurrentes | Acepta hasta tres IDs del índice, sin extractos. | Se recuperaron seis entradas con ambas materias. La simulación mostró dos fichas, sus extractos y sus fuentes. |
| Rectificación o respuesta breve | Envía solo los mensajes del usuario. | Se verificó que envía también la pregunta previa y que conserva los candidatos durante la rectificación. |
| Consulta fuera del ámbito | Se llama al modelo con el índice. | El ejemplo del bizcocho recuperó cero entradas y evita la llamada. |
| Referencia inventada | Ya rechaza IDs desconocidos. | También rechaza IDs válidos que no pertenecen a los documentos recuperados y descarta las frases añadidas por el proveedor. |
| Cuota y error de conexión | Error de proveedor genérico. | El proveedor simulado produjo 429 y 503. La interfaz distingue cuota de indisponibilidad. |

Estas pruebas miden el protocolo, la recuperación y la interfaz. La clasificación semántica real de Gemini queda pendiente de la sesión piloto y de la nueva URL publicada. La versión 4 de la función está activa. En vivo devolvió 204 al origen experimental, 401 sin sesión y con token inválido, y 403 a un origen ajeno. La cuenta piloto necesita conectarse personalmente para verificar una consulta real.

Pasaron la validación del contenido, los 523 tests, el lint, TypeScript y el exportado estático con la ruta experimental. En Chromium se verificaron 360 y 1280 píxeles, navegación, carga de recursos, consulta con rectificación, enlaces, errores simulados y precarga de alcoholemia.

## Actualización del 04/12/2026

La validación semántica pendiente se ejecutó con llamadas reales a Gemini 3.1 Flash-Lite y se documentó en [la auditoría real](auditoria-gemini-real-2026-12-04.md). El código y el workflow de Pages se trasladaron al repositorio experimental independiente, que ahora compila su propio `main`. La función pública de Supabase requiere un despliegue aparte para recibir las correcciones del contrato con Gemini.
