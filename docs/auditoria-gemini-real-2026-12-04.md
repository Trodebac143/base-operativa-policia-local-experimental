# Auditoría real del asistente con Gemini · 04/12/2026

## Alcance y conexión

Se utilizó exclusivamente `gemini-3.1-flash-lite` con la clave ya inyectada en Cloud. La presencia de `GEMINI_API_KEY` se verificó sin imprimir su valor. El dominio autorizado respondió a una petición real con `OK.` y metadatos de uso. No se modificó la facturación ni se configuró otro modelo. La API devolvió `serviceTier: standard`, campo que **no acredita** si el proyecto de Google está en modalidad gratuita. La cuenta y sus límites de facturación no son consultables con esta clave; antes de uso continuado debe confirmarse el plan en Google AI Studio.

La primera petición de Node falló localmente en DNS por omitir el proxy de Cloud; no llegó al proveedor. Con `NODE_USE_ENV_PROXY=1` y con `curl`, la comunicación funcionó. Hubo un HTTP 503 real por alta demanda y cinco peticiones que agotaron el tiempo de espera. No se recibió HTTP 429. La función conserva el tratamiento diferenciado de cuota y error de proveedor.

## Volumen y resultados

- **79 peticiones reales enviadas** al endpoint de Gemini 3.1 Flash-Lite en esta auditoría. Se recibieron 74 respuestas HTTP: 73 con 200 y una con 503. Cinco peticiones terminaron localmente por tiempo de espera, por lo que no se conoce su resultado en el proveedor. El intento DNS fallido no se incluye.
- **34 supuestos ficticios distintos** evaluados en la batería. Con el esquema corregido, los 34 recuperaron la ficha principal esperada o se abstuvieron correctamente en el caso ajeno. Esta cifra mide el destino principal; no equivale a 34 respuestas impecables.
- En la primera pasada de 27 supuestos: 9 superados, 2 sin ficha esperada y 16 errores de respuesta o transporte. Los 18 no superados se repitieron tras corregir el contrato de generación y pasaron en el criterio principal. Siete supuestos adicionales completaron la batería. La prueba 33 se repitió por un timeout posterior.
- Dos peticiones reales con historial comprobaron la respuesta a una aclaración y una rectificación sobre ITV; ambas llegaron a la ficha de vehículo estacionado.
- La última recuperación se repitió en cinco casos críticos y en un caso de ruido. Reconoció perro con vacunación y RIVIA, ITV más seguro, mesas en vía pública y perro sin chip más suelto. El ruido de un local quedó limitado a Convivencia tras retirar la ficha de terraza que se había añadido sin indicio de terraza.
- Los 34 resultados finales de la batería tienen metadatos por **38.814 tokens** (35.413 de entrada y 3.401 de salida). Sumando los metadatos conservados de pruebas iniciales, repeticiones y diagnósticos, el consumo observado asciende a **95.826 tokens**. El 503 y los cinco timeouts no ofrecieron uso; el total real puede ser mayor. La API no expuso cuota disponible ni coste.

Las evidencias por petición están en `auditoria-gemini-baseline.json`, `auditoria-gemini-real.json`, `auditoria-gemini-contexto.json`, `auditoria-gemini-final-targeted.json` y `auditoria-gemini-ruido-final.json`. Siete respuestas de una ejecución solapada se conservaron en la salida de la sesión, pero el fichero final fue sobrescrito por la reparación concurrente; su uso conocido suma 8.022 tokens y está incluido en el total anterior.

## Calidad operativa

| Supuesto | Resultado observado |
| --- | --- |
| «Venta» | La interfaz reconoce la materia y pregunta por los hechos sin gastar cuota. En la llamada diagnóstica, el modelo recuperó venta no sedentaria y pidió autorización. Antes del cambio de esquema agotaba los tokens generando un ID inválido. |
| Perro sin vacuna ni registro RIVIA | Seleccionó identificación y vacunación, con la cautela de comprobar la exigibilidad y vigencia de la vacuna. No debe inferirse ausencia de microchip solo de la falta de registro. |
| Vehículo circulando sin seguro e ITV caducada | Seleccionó las dos fichas, preservó la comprobación oficial del seguro y las medidas propias del supuesto. |
| Establecimiento con mesas en vía pública | Recuperó Terrazas y preguntó por la autorización; no presumió infracción por la mera presencia de mesas. |
| ITV tras aclaración y rectificación | Mantuvo el contexto y pasó a la ficha de estacionamiento. |
| Ruido de un local | Inicialmente añadió una ficha de terraza sin hecho que la sostuviera. La recuperación final dejó solo Convivencia; la última respuesta real seleccionó esa ficha. |
| Venta doméstica de bizcochos a la familia | Se abstuvo pese a recuperar términos léxicos de venta ambulante. |

La respuesta del asistente es una **selección estructurada**. El servidor compone los puntos con texto de fichas validadas, no con prosa jurídica generada. La interfaz muestra la fuente jurídica de cada ficha y permite abrir el motor operativo original. Esta arquitectura limita citas inventadas, pero la selección de una ficha o comprobación puede ser imprecisa. En particular, algunas preguntas fueron genéricas o sobre datos que el usuario ya había indicado; se mejoraron cuatro formulaciones frecuentes, aunque esa limitación sigue abierta. La batería verificó destinos y utilidad orientativa, no certificó de nuevo la corrección jurídica de las 72 fuentes del catálogo.

## Diagnóstico por capa

| Capa | Hallazgo y actuación |
| --- | --- |
| Comprensión de Gemini | Entendió la mayoría de los hechos, concurrencias y rectificaciones. Persistieron selecciones accesorias no acreditadas y elecciones poco útiles de la comprobación siguiente. |
| Recuperación y conocimiento | El léxico de «mesas en la vía pública», RIVIA y vacunación era insuficiente; se ampliaron alias y la prioridad de materias. El ruido de un local podía recuperar Terrazas; se bloqueó esa asociación sin indicio de terraza. El índice aún es léxico y tiene un máximo de seis entradas. |
| Instrucciones al modelo | Se reforzó la obligación de devolver los campos de aclaración. Las instrucciones siguen sin conseguir siempre que pregunte por el hecho más decisivo y aún no respondido. |
| Formato de respuesta | Los IDs de texto libre provocaron `MAX_TOKENS` y JSON incompleto. El esquema ahora enumera exclusivamente los IDs recuperados, exige `kind`, `questionId`, `check` y `entries`, usa pensamiento mínimo y dispone de 1.024 tokens de salida. |
| Validación posterior | Se conservó el rechazo de IDs ajenos al índice, el descarte de texto libre y la supresión de resultados condicionales. Una respuesta incompleta produce error seguro y posibilidad de reintento; el validador no puede detectar todas las selecciones semánticamente imprecisas. |
| Comunicación técnica | Node necesitó el proxy de Cloud. Un 503 y cinco timeouts muestran que disponibilidad y latencia no son completamente controlables; las consultas no tuvieron reintento automático para respetar la cuota. |

Las limitaciones **principales** observadas procedían del contrato de formato y de la recuperación, no de la capacidad básica del modelo: tras esas correcciones, el criterio de ficha principal pasó de 9/27 a 34/34. La elección de preguntas y de fichas accesorias sigue dependiendo de Gemini y de la granularidad editorial de las comprobaciones.

## Publicación y límites pendientes

El código y este informe se publican solo en `Trodebac143/base-operativa-policia-local-experimental`, versión `0.14.2-experimental.1`. El workflow de Pages toma ahora este mismo repositorio y ejecuta validación, tests, lint y exportación. La función `consultar-fichas` de Supabase requiere un despliegue independiente para que el backend público utilice el nuevo esquema; este trabajo no modificó Supabase ni el repositorio estable. Por ello, un Pages actualizado por sí solo **no acredita** que la función pública ya ejecute estas mejoras.

Pendiente: confirmar en Google AI Studio que la clave pertenece a un proyecto en plan gratuito, verificar el despliegue de la Edge Function actualizada con una cuenta piloto autorizada y medir la calidad de preguntas en una muestra humana mayor. No se activó ningún servicio de pago.
