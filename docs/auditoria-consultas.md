# Auditoría de consultar-fichas

## Incidente del 4 de diciembre de 2026

Supabase registró seis POST 502 de `consultar-fichas` entre las 12:13:08 y las 18:51:20, hora de Madrid. Uno correspondió a la versión 4 y cinco a la versión 5. El último fue en la versión 5, duró 2218 ms y consta con `EDGE_FUNCTION_ERROR`. El registro de Auth inmediatamente anterior devolvió HTTP 200 al consultar la sesión. Los registros de la función en esa ventana no contienen un error de aplicación que identifique la etapa o el estado de Gemini. [Registros de Edge Functions](https://supabase.com/dashboard/project/fykjtidlqkqmlyiuyugl/functions/consultar-fichas/logs)

El código desplegado recoge las excepciones HTTP, de conexión, de formato y de selección en un único `catch` que devuelve 502, salvo excepciones expresas de cuota o configuración. Una ficha desconocida o duplicada abortaba todo el turno. Una aclaración cuyo índice no era válido o ya se había enunciado podía sustituir todas las fichas del turno por una abstención. Los registros históricos no permiten atribuir el incidente a un rechazo de Gemini, a una salida truncada, a JSON inválido o a referencias inválidas. Los 2218 ms de la última ejecución quedan por debajo del timeout local de 20 segundos. Al repetir la recuperación con el código y el índice empaquetados en la v5 desplegada, ambas fichas estaban entre las seis candidatas. La de identificación aparecía primera y la de vacunación quinta, acompañadas de cuatro fichas de menor pertinencia. Esa prueba tampoco reproduce la salida histórica de Gemini.

## Contrato de respuesta y diagnóstico

- Gemini recibe un JSON Schema acotado y hasta ocho entradas recuperadas. De cada entrada recibe sus campos de identificación, comprobaciones y advertencias. El backend comprueba la terminación de Gemini y el JSON, valida el tipo de la respuesta y resuelve cada ficha contra el conjunto recuperado. Los puntos visibles proceden del catálogo. [Salida estructurada](https://ai.google.dev/gemini-api/docs/structured-output) · [API de Gemini](https://ai.google.dev/api/generate-content)
- Si una ficha o una aclaración no supera la validación, se conservan las fichas y los puntos válidos. El cliente muestra «Respuesta parcial». Una aclaración pendiente suprime el resultado documental de su materia. Las fichas condicionales y los módulos guiados mantienen sus comprobaciones y enlaces.
- Un fallo del proveedor, su configuración o una selección sin referencias válidas activan `kind: "catalog"`. Esta respuesta contiene IDs y una referencia de consulta. La interfaz la presenta como búsqueda directa y muestra las fichas originales y sus fuentes. Ante un 502 del backend anterior o un fallo de transporte, vuelve a verificar la cuenta piloto antes de usar el índice local. Un 401, un 403 y el límite local 429 conservan su tratamiento.
- La recuperación da prioridad a las cláusulas de una consulta concurrente y luego completa el contexto con las coincidencias mejor puntuadas. En el supuesto del perro, el índice real ofrece `AN-OP-010` para vacunación antirrábica y `AN-OP-001` para identificación e inscripción. Ambas aparecen en el resultado directo del catálogo. La falta de alta registral no convierte el supuesto en una falta de censo municipal o de registro PPP.
- Los registros de aplicación incluyen etapa, código, referencia aleatoria y estado HTTP del proveedor cuando está disponible. Los códigos distinguen configuración y credenciales, cuota, red, tiempo de espera, autorización del proveedor, solicitud rechazada, error remoto, bloqueo, truncamiento, envoltorio o JSON inválidos, esquema y selección. No incluyen el texto de la consulta, las respuestas del proveedor, los tokens, las credenciales ni el identificador de usuario. Los fallos de actualización del índice tienen sus propios códigos y conservan la última copia válida.

## Verificación

La batería contiene 36 supuestos ficticios y 41 turnos, con hechos concurrentes, ambigüedades, rectificaciones, contexto conversacional y comprobaciones de procedencia jurídica. El modo catálogo comprueba la presencia de las fichas esperadas en la recuperación. El modo Gemini usa el adaptador y el manejador experimental, exige el modelo actual y comprueba, además, fichas excluidas, aclaraciones, abstenciones, referencias y resultados improcedentes. El runner usa una sesión local ficticia para aislar las pruebas de Gemini del acceso a la instancia de Supabase publicada.

| Comprobación | Resultado |
| --- | --- |
| Recuperación contra el catálogo publicado en la base de código | 36/36 supuestos y 41 turnos |
| Pruebas del backend y del contrato, con fallos y salidas simulados | 12/12 |
| Validación de la entrada empaquetada de la Edge Function | `deno check` correcto en Deno 2.1.4 |
| Pruebas de la aplicación base con el cambio de interfaz | 538/538 y exportación estática completada |
| Interfaz en Chromium con respuestas HTTP controladas | 4/4: 502 de la versión anterior, catálogo del backend, sesión caducada y respuesta parcial |
| Consulta real a `gemini-3.1-flash-lite` | Pendiente. El entorno de auditoría no tiene una credencial de nivel gratuito verificada. Se realizaron 0 llamadas. |

Genera `catalog-source.json` con `node scripts/empacar-asistente.mjs` en la copia de la aplicación base. Ejecuta las pruebas desde este repositorio:

```bash
node --test tests/*.test.mjs
node tests/auditar-consultas.mjs --catalogo /ruta/catalog-source.json
```

Con `GEMINI_API_KEY` disponible como secreto y después de comprobar en Google AI Studio que el proyecto usa el nivel gratuito sin facturación, ejecuta:

```bash
GEMINI_FREE_TIER_CONFIRMED=true node tests/auditar-consultas.mjs --gemini /ruta/catalog-source.json
```

El runner hace como máximo una llamada por turno, con un intervalo mínimo de diez segundos. Se detiene ante HTTP 429 y otros errores que impiden continuar. Se puede seleccionar un supuesto pasando su ID como último argumento. El informe indica cuántos casos se completaron y cuántas llamadas se realizaron. El nivel aplicable a la clave se verifica en Google AI Studio. [Cuotas de Gemini](https://ai.google.dev/gemini-api/docs/rate-limits)
