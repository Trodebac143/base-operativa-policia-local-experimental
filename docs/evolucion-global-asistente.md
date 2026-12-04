# Evolución global del asistente experimental

La versión `0.14.2-experimental.3` incorpora orientación conversacional para las 24 materias publicadas y añade la ejecución de todas las rutas de Urbanismo. El asistente comparte sesión con «Buscar fichas» y mantiene el acceso a los recorridos tradicionales.

## Inventario y cobertura

La unidad de medida es un destino operativo que ya existía en la aplicación. Se contaron 102 fichas validadas, 5 rutas de Urbanismo, 15 controles de Establecimientos, 16 conceptos de Seguridad Pública, 7 áreas de VMP/VPL, 8 casos prácticos de VMP/VPL y 1 calculadora de alcoholemia. Las ramas, artículos, ayudas, medidas, variantes y documentos se inventarían como dependencias o referencias de sus destinos.

| Módulo | Unidades | Ejecutables | Orientación documental |
| --- | ---: | ---: | ---: |
| Animales | 19 | 0 | 19 |
| Seguridad Vial | 47 | 4 | 43 |
| Policía Administrativa | 72 | 5 | 67 |
| Seguridad Pública | 16 | 0 | 16 |
| **Total** | **154** | **9 (5,8 %)** | **145 (94,2 %)** |

- **Plena** en Urbanismo. Las cinco rutas usan las entradas, las comprobaciones visibles y las salidas del motor vigente.
- **Parcial** en ITV y seguro obligatorio. Se ejecutan las dos fichas de ITV caducada y las dos de seguro convencional de la Fase 4. Las condiciones restantes, los resultados desfavorables o negativos y los seguros de VMP/VPL conservan su recorrido tradicional.
- **Documental** en las otras 21 materias. El asistente ofrece comprobaciones, criterios de referencia y acceso al destino original. La ejecución conversacional de sus motores queda pendiente.
- **154 de 154** unidades activas tienen destino en el catálogo, con comprobación automatizada por identificador. Esta cifra mide el alcance del catálogo. La recuperación por lenguaje natural depende del contexto y del reconocimiento de la consulta.

El inventario registra 140 archivos de `contenido/` y 131 referencias adicionales, entre ellas 72 fuentes y 9 documentos. Incluye los subgrupos de Permisos y Convivencia, las variantes ARCI y las salidas condicionadas de Terrazas, Convivencia, Venta y Establecimientos. El catálogo penal conserva la indicación de preceptos o penas pendientes. Los PDF y las guías visuales se abren desde sus destinos originales. Los árboles históricos de ITV y Seguro conservan su trazabilidad y los recorridos ejecutables siguen la comparación con las fichas y medidas vigentes realizada en [Fase 4](asistente-operativo-fase4.md).

Genera el inventario con `node scripts/inventariar-asistente.mjs out/asistente-cobertura.json` después de crear `out/`. El proceso de GitHub Pages publica el mismo archivo en [asistente-cobertura.json](https://trodebac143.github.io/base-operativa-policia-local-experimental/asistente-cobertura.json). El generador detecta un archivo de contenido sin clasificar o una ficha validada que falte del catálogo.

## Cómo se resuelve una consulta

1. El catálogo se deriva de las mismas fichas, datos y fuentes que utiliza la interfaz tradicional. Los términos de las variantes ayudan a recuperar el destino principal y los textos probatorios se conservan en su origen.
2. La recuperación combina identificadores, términos específicos, sinónimos y cercanía textual. Para mensajes con varios hechos reserva opciones de cada fragmento antes de ordenar las coincidencias generales.
3. Gemini 3.1 Flash-Lite devuelve hechos con evidencia literal, referencias a entidades y un plan de orientación con identificadores de fragmentos. La respuesta se construye con el texto de la Base y los resultados de los motores. El servidor valida los tipos y los límites de cada adaptador y selecciona la pregunta siguiente a partir de las comprobaciones pendientes.
4. Cada entidad puede activar varios recorridos. El motor puede cerrar uno o devolver una comprobación pendiente mientras la respuesta incluye orientación documental sobre otro. Las rectificaciones conservan los hechos de otros supuestos y retiran las comprobaciones que dejan de ser aplicables.
5. Cada resultado indica el recorrido o la ficha de procedencia y sus fuentes. Una orientación puede explicar qué comprobar y qué criterio consultar. La resolución se obtiene completando el recorrido tradicional cuando el motor correspondiente aún está pendiente de integración.

El protocolo **2** admite campos de varias opciones, orientación y referencias de seguimiento. El backend sigue aceptando el protocolo **1** para la interfaz anterior. Los cursores están firmados y ligados a la cuenta, al protocolo y a la huella de conocimiento. Caducan tras una hora sin actividad y se limitan a 50 turnos y cinco entidades. El navegador los conserva en memoria. Las consultas en curso requieren reinicio si cambia la huella de conocimiento.

La función mantiene Supabase Auth, la autorización mediante `app_metadata.base_operativa_ia`, la limitación por cuenta y los orígenes anteriores. La arquitectura de proveedores se conserva. La operación conversacional exige Gemini 3.1 Flash-Lite con la configuración de pago desactivada.

## Integración por bloques

| Bloque | Trabajo de integración y criterio de paso |
| --- | --- |
| Urbanismo | Bloque integrado. Verificar progreso, rectificación y salidas con los mismos valores en ambos recorridos. |
| Terrazas, Convivencia, Venta y Establecimientos | Extraer los motores que todavía dependen de la interfaz a funciones compartidas. Incorporar el contrato común de condiciones, comprobaciones incompletas, cifras, texto y derivaciones. Validar todas las salidas y las combinaciones concurrentes contra el recorrido tradicional. |
| Tráfico, Permisos, Alcoholemia y VMP/VPL | Adaptar entradas numéricas, fechas de vigencia y regímenes transitorios. Comparar métodos, magnitudes, medidas, variantes ARCI y resultados fronterizos con los motores existentes. |
| Animales | Asociar las comprobaciones de cada ficha con hechos tipados compartidos entre identificación, sanidad, PPP, abandono y convivencia. Mantener el sentido de las comprobaciones pendientes y de las derivaciones penales. |
| Seguridad Pública y Patrimonio | Adaptar las comprobaciones fácticas, los estados de incertidumbre y las derivaciones procesales. Verificar cada salida con sus motores y preceptos antes de habilitarla en conversación. |

Cada bloque conserva el mismo destino tradicional. El inventario cambia una unidad a ejecutable cuando hay un adaptador registrado y una prueba de paridad con su recorrido de referencia. Los apoyos con revisión pendiente mantienen esa condición.

## Validación reproducible

`npm run validar:contenido`, `npm test`, `npm run lint` y `npm run build:pages` comprueban el contenido, la regresión, el contrato de sesión y la compilación. La batería local prueba también las ramas válidas de Urbanismo, la coexistencia de materias, la validación de fragmentos y los accesos del endpoint.

La batería real de supuestos ficticios se reproduce con `node scripts/verificar-cobertura-gemini.mjs --plan-gratuito-confirmado`. Requiere el secreto `GEMINI_API_KEY` y confirmación de modalidad gratuita. Registra el número y estado de las llamadas, el resultado por supuesto y los tokens declarados por Gemini. Los parámetros `--desde=NN` y `--hasta=NN` permiten repetir un bloque. Una respuesta 429 detiene el ensayo y mantiene explícitos los casos pendientes.

### Resultados del ensayo

| Ensayo | Llamadas HTTP | Aprobadas | Fallidas | Tokens declarados |
| --- | ---: | ---: | ---: | ---: |
| Batería completa corregida | 34 | 34 | 0 | 134.981 |
| Revalidación de publicación, supuestos 26 a 34 | 9 | 9 | 0 | 40.333 |
| Navegador contra el paquete de publicación | 3 | 3 | 0 | 10.180 |

La batería completa usó 129.986 tokens de entrada y 4.995 de salida. La revalidación usó 38.122 de entrada y 2.211 de salida. En total, los ensayos del banco y su traza registraron 154 intentos HTTP, 153 respuestas 200 y 707.866 tokens declarados. Los tres ensayos locales de navegador se midieron aparte. Se usó el proyecto gratuito confirmado en Google AI Studio. La revalidación final completó los casos pendientes de una repetición intermedia.

Se pasaron 560 pruebas automatizadas. La prueba de navegador usó la exportación de Pages, el paquete de la Edge Function, Gemini real y autenticación simulada. Comprobó la entrada al piloto, la apertura de una ficha de Animales y la navegación a la ruta de riesgo de Urbanismo. El paquete respondió 401 sin token, 403 ante falta de autorización u origen ajeno y 200 para una solicitud con protocolo 1. La sesión con la cuenta piloto de producción queda pendiente.

La evaluación distinguió estos fallos:

- **Interpretación.** Gemini omitió la clase de vehículo expresada en un seguimiento. El contrato prioriza la pregunta pendiente y admite una respuesta directa inequívoca vinculada a esa entidad.
- **Recuperación y contexto.** La búsqueda conjunta podía perder una materia concurrente o proponer fichas de otra materia al pedir la fuente. La recuperación reserva opciones por fragmento de consulta y vincula la petición de fuentes a las referencias de la orientación anterior.
- **Instrucciones y formato.** Algunos mensajes documentales activaban motores o producían una respuesta incompatible con el contrato. La petición ofrece los motores cuyo ámbito coincide y simplifica el formato en los turnos documentales.
- **Validación y decisión.** El servidor descarta identificadores y fragmentos ajenos al catálogo recuperado. Las condiciones ocultas se descartan al rectificar. Las selecciones exclusivas incompatibles generan una contradicción y una comprobación pendiente.
- **Comunicación con el proveedor.** Una solicitud intermedia falló sin respuesta HTTP. El ensayo se detuvo y los supuestos pendientes se repitieron con el mismo proveedor y plan. La API informó del consumo de tokens y no indicó la cuota restante.

El registro de «Venta» ofreció una aclaración. Vacunación y RIVIA se conservaron como cuestiones concurrentes, y las mesas en la vía pública se orientaron a Terrazas. La consulta de ITV y seguro resolvió cada vía por separado y cambió ambas salidas al corregir la circulación del vehículo. La consulta mixta de ruido y terraza incluyó además una referencia de inspección de locales de relevancia menor. La orientación documental conserva el contexto de la última materia y las fuentes consultadas. La memoria de hechos tipados y el cierre jurídico corresponden a los motores integrados.

La causa principal de los fallos corregidos fue la forma de seleccionar, acotar y mantener el conocimiento entre turnos. La interpretación de Gemini sigue introduciendo omisiones y coincidencias secundarias, que el diálogo puede acotar sin alterar el criterio de un motor.

La huella del paquete de publicación es `1006c129b78b561d7a9798cef079018a3c4416d0c11bd3e0e053e3b3d2a36ee3`.

## Restauración de la edición anterior

El punto `evolucion-global-restauracion-v7` corresponde a Git `e36d0205cb4b319115953f99d9337e2c4c172055`, aplicación `0.14.2-experimental.2`, protocolo 1 y Edge Function v7.

1. Obtener la etiqueta en una copia de trabajo aislada del repositorio experimental. Instalar las dependencias con `npm ci` y generar los once archivos con `node scripts/empacar-asistente.mjs`.
2. Redesplegar solo `consultar-fichas` en el proyecto `fykjtidlqkqmlyiuyugl`. Usar los archivos de `work/asistente/`, `index.mjs` como entrada y `verify_jwt=false`, que conserva la validación Auth en el código. Supabase asignará otro número de versión. Comprobar los archivos contra el paquete recuperado.
3. Para restaurar Pages, revertir el cambio en la rama `main` del experimental y esperar su workflow de publicación. Verificar que la edición servida y el backend usan el protocolo 1. Los usuarios pueden abrir una consulta nueva para obtener un cursor compatible.

La restauración conserva los secretos y los permisos del piloto.
