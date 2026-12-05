# Evaluación del chatbot con OpenAI · 05/12/2026

## Estado

**Bloqueada por credencial.** Se recuperó la rama `prototipo/chatbot-generativo` en `98e8f24`, se compiló el mismo paquete de conocimiento y se preparó el banco congelado. La primera petición a `gpt-6.2-sol` devolvió HTTP 401, código `invalid_api_key`, antes de producir una respuesta. Una comprobación independiente de autenticación en `GET /v1/models/gpt-6.2-sol` devolvió el mismo 401. El secreto está presente en Cloud, pero su valor no fue aceptado por OpenAI. No se imprimió ni guardó la clave.

No hay resultados de calidad de OpenAI que permitan compararlo aún con Gemini. El intento rechazado no devolvió metadatos de tokens; el consumo de modelo observado es cero. El fichero [auditoria-openai-chatbot.json](auditoria-openai-chatbot.json) conserva el HTTP, código de error y reserva previa estimada. No se hicieron reintentos de pago.

## Comparación pendiente

El banco original contiene **9 diálogos, 11 turnos y 27 comprobaciones**, no 27 consultas. Sus textos, divisiones y criterios no se han modificado. [El informe previo](chatbot-generativo-experimento.md) registró estos resultados para Gemini 3.1 Flash-Lite:

| Arquitectura | Comprobaciones | Reserva | Turnos completos | Tokens |
| --- | ---: | ---: | ---: | ---: |
| Asistente experimental de referencia | 15/27 | 8/16 | 5/11 | 47.464 |
| Generativo por bloques | 8/27 | 4/16 | 2/11 | 201.500 |
| Generativo selectivo | 7/27 | 4/16 | 2/11 | 65.411 |
| OpenAI por bloques | Pendiente | Pendiente | Pendiente | 0 observados |
| OpenAI selectivo | Pendiente | Pendiente | Pendiente | 0 observados |

La referencia Gemini mostraba más criterios útiles, pero era fragmentaria. Los modos generativos perdían condiciones jurídicas y párrafos en la validación de anclajes. La recuperación selectiva usaba muchos menos tokens que los bloques amplios. Aún no puede atribuirse ningún fallo adicional a OpenAI.

## Preparación y control de coste

El ejecutor [comparar-chatbot-openai.mjs](../scripts/comparar-chatbot-openai.mjs) utiliza el mismo núcleo, el mismo conocimiento y los mismos criterios en los modos `selectivo` y `bloques`. Conserva los turnos de seguimiento dentro de cada diálogo. Solicita `gpt-6.2-sol` por Responses API, razonamiento `low`, sin almacenamiento, con 1.500 tokens de salida máximos por llamada. Mantiene el proveedor Gemini disponible y no cambia la función desplegada.

La primera fase limita el ensayo a tres turnos representativos: desaparición de gata, rectificación a sustracción y permiso internacional. Solo después de revisarlos se habilita el resto. Antes de **cada llamada** se estima el coste de entrada de forma conservadora con los bytes UTF-8 del cuerpo, más 1.024 tokens de margen, y se reserva el máximo de salida. La suma de cargos observados y reservas sin datos de uso no puede exceder **1 USD** en el ejecutor. El resultado de cada llamada registra, si la API los entrega, tokens de entrada, entrada en caché, salida y razonamiento. No hay reintentos automáticos.

Las tarifas estándar publicadas para este modelo son 2 USD por millón de tokens de entrada, 0,10 USD por millón de entrada en caché y 10 USD por millón de salida, incluidos los tokens de razonamiento. Fuente: [ficha oficial de GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol). El límite es una **estimación local**, no un límite de facturación de la cuenta. Un timeout sin metadatos mantiene la reserva para no infraestimar el gasto.

## Siguiente paso

Corregir `OPENAI_API_KEY` en los secretos del entorno Codex Cloud y volver a ejecutar `NODE_USE_ENV_PROXY=1 node scripts/comparar-chatbot-openai.mjs --fase=piloto`. Tras revisar los tres resultados y su gasto, ejecutar `--fase=resto`. Comparar las respuestas visibles y las fuentes con los 27 criterios congelados, y hacer una revisión jurídica manual de las respuestas aprobadas automáticamente. No se ha modificado Supabase, el repositorio estable ni el despliegue público.
