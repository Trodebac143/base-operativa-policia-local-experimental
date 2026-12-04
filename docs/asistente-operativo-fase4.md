# Fase 4 del asistente operativo experimental

Versión de la aplicación `0.14.2-experimental.2`, protocolo conversacional `1` y versión de conocimiento `bea9a9dcf1ae0d533852141d5d0a08600c32f5a90f571074aa2a8e27df8ed0a7`. La intervención cubre ITV caducada, seguro obligatorio convencional y la ruta **Queja o aviso por posible obra irregular**. «Buscar fichas» conserva el asistente anterior con la misma sesión piloto. También siguen disponibles los módulos y fichas de consulta tradicionales.

## Inventario y referencias de aceptación

La Base tiene 102 fichas validadas y 72 fuentes jurídicas. Las fichas editables viven en `contenido/`, la interfaz lee su índice generado y las referencias se resuelven en el catálogo central de fuentes. Esta fase utiliza las fichas originales y los mismos planes de medidas, formatos de boletín y resolutores que utiliza la interfaz. Ningún JSON jurídico fue editado.

| Recorrido | Entradas y condiciones usadas | Referencia tradicional y salida | Dependencias y fuentes |
| --- | --- | --- | --- |
| ITV caducada con circulación | Vencimiento de la inspección periódica y circulación efectiva en el momento del hecho | Ficha `TR-ITV-OP-001`, con resultado, ARCI, cuantía, responsable, competencia y plan de medidas de la ficha vigente | `data/traffic.ts`, fuentes de la ficha y referencia común de medidas |
| ITV caducada con estacionamiento | Vencimiento, estacionamiento en vía pública, alta y puesta en circulación acreditadas | Ficha `TR-ITV-OP-002`. Se mantienen la proporcionalidad, las advertencias y la comprobación separada de otros presupuestos | Mismas dependencias y referencias propias de esta variante |
| Seguro convencional | Clase de vehículo, sujeción al seguro, vigencia o carencia, consulta oficial realizada y uso efectivo | Fichas `TR-SOA-OP-001` y `TR-SOA-OP-002`, cada una con su fila ARCI por clase, literal de boletín y medidas. El estacionamiento no elimina por sí solo la obligación | `variantes_arci` de la ficha, `insuranceBulletinText`, plan de medidas y fuentes propias de SOA |
| Urbanismo · queja o aviso | Comprobación directa desde un lugar de acceso legítimo. Si la respuesta es afirmativa, también se requiere indicar la actuación observada | Ruta `queja`. El resolutor devuelve la actuación de queja comprobada o no comprobada y, cuando procede, enlaza a Obras en ejecución | Preguntas, opciones, condición de visibilidad y seis fuentes del módulo. La interfaz y el diálogo comparten `urbanismoProgress` y `resolveUrbanismoRoute` |

Los árboles históricos de ITV y Seguro se examinaron antes de diseñar los adaptadores. El nodo `N2` de ITV enviaba cualquier respuesta negativa sobre circulación a la ficha de estacionamiento. La ficha vigente precisa una vía pública y la comprobación de alta y puesta en circulación. El prototipo pregunta por separado y deriva los casos fuera de estos presupuestos. En Seguro, el nodo histórico distinguía clase, excepciones, vigencia y uso, pero el cierre requiere la variante ARCI, la consulta oficial y el plan de medidas actuales. Para ambos bloques, la equivalencia se contrasta con las fichas vigentes que consulta el agente. No se conectan los JSON históricos a la ejecución nueva.

| Recorridos inventariados que conservan su acceso tradicional | Punto de integración |
| --- | --- |
| Resto de ITV, Seguro VMP/VPL, Permisos y Animales | Fichas, variantes y derivaciones. El motor de VMP distingue clasificación, documentación, seguro, circulación, técnica y edad. |
| Alcoholemia | Calculadora, EMP, clase de vehículo y condiciones de aplicación. |
| Terrazas, Venta no sedentaria y Convivencia | Campos, visibilidad, precedencia de salidas, derivaciones y cálculos que actualmente usan sus componentes. |
| Establecimientos y las otras cuatro rutas de Urbanismo | `resolveEstablishmentInspection` y `resolveUrbanismoRoute`, con sus condiciones, incidencias, fuentes y agrupaciones. |
| Seguridad Pública, Patrimonio y derivaciones penales | Hechos observables, catálogo penal, gravedad y motor procesal común. |

## Diálogo y control de resultados

`operational_turn` se ofrece en la Edge Function `consultar-fichas` después de comprobar el JWT con Supabase Auth y el permiso en `app_metadata`. La operación anterior de fichas conserva su contrato. El registro de proveedores sigue admitiendo sus adaptadores existentes. En consulta guiada se exige Gemini 3.1 Flash-Lite con la autorización de pago desactivada.

Gemini selecciona entidades, recorridos y valores permitidos, anclados en un fragmento literal del mensaje. También elige entre formulaciones revisadas de pregunta cuando hay más de una disponible. El motor determina qué campo cambia la resolución y el servidor monta la pregunta con ese campo. La interpretación no puede enviar artículos, sanciones ni actuaciones al usuario. El servidor comprueba referencias de entidad, tipos, valores y presencia del fragmento en el mensaje.

Los hechos conservan entidad, turno y estado. Un dato desconocido no se pregunta otra vez automáticamente. Dos valores incompatibles sin rectificación suspenden el resultado que depende del dato. Una rectificación recalcula las ramas afectadas, conservando el resto. Si un nuevo hecho hace inaplicable una respuesta dependiente de Urbanismo, se descarta esa respuesta. Las fichas resueltas mantienen sus fuentes y se pueden abrir desde el diálogo. La consulta admite rectificaciones después de cerrarse.

Un cursor firmado lleva los valores tipados, el turno y la última pregunta. Está vinculado a la cuenta, al protocolo y a la versión de conocimiento. Caduca tras una hora sin actividad y admite hasta 50 turnos y cinco entidades. El cursor no guarda textos completos ni usa persistencia en base de datos. El navegador lo conserva en memoria. Una recarga reinicia la consulta. La firma permite detectar cambios y cruces de cuenta. El prototipo permite continuar desde un cursor anterior aún válido en la misma cuenta.

`scripts/empacar-recorridos.mjs` genera el módulo del backend a partir del código y del contenido canónico y calcula su identificador de conocimiento con SHA-256. El flujo guiado usa ese paquete fijo. El refresco desde Pages permanece en la búsqueda de fichas anterior. Un cambio de paquete invalida los cursores de la versión precedente.

## Resultados de prueba

- **Regresión automatizada.** 550 pruebas superadas. Siete pruebas nuevas cubren concurrencia, equivalencia de datos jurídicos con las cuatro fichas tradicionales, dos entidades, conflictos, hechos desconocidos, comprobación oficial pendiente, las dos salidas de la queja de Urbanismo, firma, vigencia, autorización y límite por cuenta. También pasaron el validador de contenido, TypeScript y la exportación de Pages.
- **Chromium con cuenta y proveedor simulados.** El exportado estático hizo el flujo de ITV y Seguro a través del manejador candidato. Mostró ITV mientras Seguro quedaba pendiente, conservó la conversación al alternar con «Buscar fichas», cerró ambos supuestos, actualizó las fichas tras rectificar y mostró los enlaces jurídicos.
- **Proveedor real en Cloud.** Se enviaron 16 peticiones al proyecto gratuito confirmado por el propietario. Quince devolvieron HTTP 200 y fin `STOP` y una devolvió HTTP 503. El reintento con el paquete final completó los cinco turnos. Google informó 18.561 tokens para las 15 respuestas y 6.187 para la pasada final. Este ensayo usó el paquete exacto del backend y el adaptador Gemini real. La sesión de esa prueba era local y ficticia.

| Turno real | Salida observada |
| --- | --- |
| Turismo circulando con ITV caducada y sin seguro | ITV `TR-ITV-OP-001` resuelta y Seguro pendiente de comprobar la sujeción |
| Sujeción comprobada y carencia confirmada por consulta oficial | ITV conservada y Seguro `TR-SOA-OP-001` resuelto. Consulta cerrada |
| Rectificación. Estacionado en vía pública, de alta y puesto en circulación anteriormente | ITV `TR-ITV-OP-002` y Seguro `TR-SOA-OP-002`. Se conservan las comprobaciones del seguro y vuelve a cerrarse |
| Aviso de un vecino por una posible obra irregular | Pregunta por la comprobación directa de la patrulla |
| La patrulla no pudo comprobar la obra directamente | Salida «QUEJA NO COMPROBADA DIRECTAMENTE», con sus fuentes y sin otra pregunta |

Para repetir la prueba real con la clave Cloud de un proyecto gratuito ya confirmado:

```bash
NODE_USE_ENV_PROXY=1 node scripts/verificar-recorridos-gemini.mjs --plan-gratuito-confirmado
```

La validación semántica cubierta es una muestra acotada. Las referencias ambiguas, rectificaciones implícitas y materias no integradas pueden necesitar reformulación o consulta de las fichas. Las pruebas locales no validan por sí solas el inicio de sesión con una cuenta real ni la credencial Google que esté guardada en Supabase para el tráfico de producción.

## Restauración

La etiqueta `fase4-restauracion-v6` fija el commit anterior `a436011a80c0b9c96ae9aac15a1fbdf1c59c0c4d`. Reconstruir su paquete en un checkout separado con `npm ci` y `node scripts/empacar-asistente.mjs`. Devolver los diez archivos de `work/asistente/` a `consultar-fichas` en el proyecto experimental `fykjtidlqkqmlyiuyugl`, con entrada `index.mjs` y `verify_jwt=false`. Supabase asignará un número de versión nuevo al código restaurado. La v6 original corresponde al bundle `87c008b98ae3f419e6dd63d921b015dc704e167d96b2ce2deef3efac004d1626`. Si también se restaura la interfaz, revertir el commit de Fase 4 en `main` del experimental y esperar al workflow de Pages.
