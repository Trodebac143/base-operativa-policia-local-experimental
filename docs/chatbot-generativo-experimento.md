# Prototipo de chatbot policial generativo

La rama `prototipo/chatbot-generativo` deriva de `66d0808`, la versión de referencia de Pages. La interfaz independiente está en `/chatbot/`. El código empaquetado para Supabase usa la función separada `chatbot-generativo`. El ensayo se ejecutó en Cloud y en una exportación local. La publicación de referencia sigue en Pages y `consultar-fichas` sigue activa en Supabase.

## Conocimiento y arquitectura

El compilador conserva los objetos completos de las **102 fichas validadas**. Organiza **254 unidades** en Animales, Seguridad Vial, Policía Administrativa y Seguridad Pública. Hay **251 unidades de bloque aptas para contexto**. El paquete conserva además una relación compartida de fuentes, anexos y registros de referencia. Los recorridos históricos y materiales auxiliares que requieren un motor tienen un estado explícito en el paquete. Las comparaciones profundas comprueban variantes, condiciones, advertencias, excepciones y referencias contra su origen. [Compilador y criterios de inclusión](paquetes-conocimiento-chatbot.md)

- **Contexto por bloques.** Selecciona los bloques pertinentes y recorre su contenido por relevancia dentro de un límite de 55.000 caracteres. Puede enviar varios ámbitos y omite unidades completas cuando se agota el presupuesto.
- **Recuperación selectiva.** Usa el mismo compilador. Prioriza unidades completas concretas, relaciones y referencias en 16.000 caracteres. La búsqueda léxica reserva espacio para cláusulas distintas y conserva contexto de las consultas anteriores.
- **Generación.** En ambas estrategias Gemini elabora prosa y una pregunta opcional. Cada párrafo propone citas literales de unidades recuperadas. El servidor comprueba los anclajes, las cifras y los conceptos críticos. Una segunda petición contrasta el párrafo con sus unidades y los hechos de la conversación. Los párrafos que carecen de apoyo se retiran.
- **Herramientas.** El modelo puede invocar una herramienta autorizada por turno. El adaptador valida las entradas explícitas y usa el motor existente de EMP, ITV caducada, seguro convencional o Urbanismo. El servidor muestra la salida del motor. El cálculo EMP se limita a la aritmética. Los motores decisionales requieren los hechos confirmados en el mismo mensaje.
- **Sesión.** El cursor firmado vincula estrategia, versión y cuenta durante una hora y hasta diez turnos. La aplicación retiene los datos en memoria. El servidor aplica autorización en Supabase Auth, limita las peticiones y rechaza identificadores evidentes. El texto sigue requiriendo solo supuestos ficticios. El prototipo usa el adaptador multiproveedor existente y exige Gemini 3.1 Flash-Lite con el pago desactivado.

## Comparación con Gemini real

Se usaron los mismos **9 diálogos ficticios**, **11 turnos** y **27 comprobaciones** en los tres modos. Seis diálogos quedaron en reserva y sus criterios permanecieron congelados durante el ensayo. Se puntuó la respuesta visible al usuario, incluidos resultados ejecutados y fuentes. La coincidencia automática se complementó con lectura jurídica de los ejemplos. La mediana excluye las pausas de cortesía introducidas por el banco. Es una muestra exploratoria con una ejecución por turno y arquitectura.

El asistente de referencia se reprodujo desde el mismo paquete que la v8. Las dos estrategias generativas usaron el mismo núcleo, commit `052a1ab` y huella `e8a2147dcba3e4d7cb3b97bc225c1a7541b12b3aae25f1f7371304c5c341d2bd`. El experimento principal obtuvo 48 respuestas HTTP 200. Un 503 adicional se registró y ese turno se retomó con la misma huella. Gemini informó del uso de tokens. La cuota restante quedó sin medición. [Datos, resultados y respuestas visibles](chatbot-comparativa-mediciones.json)

| Arquitectura | Comprobaciones | Reserva | Turnos con todos sus criterios | Mediana | Llamadas con respuesta | Tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Experimental actual | 15/27 | 8/16 | 5/11 | 2,71 s | 11 | 47.464 |
| Generativo por bloques | 8/27 | 4/16 | 2/11 | 4,83 s | 19 | 201.500 |
| Generativo selectivo | 7/27 | 4/16 | 2/11 | 4,25 s | 18 | 65.411 |

### Tokens declarados por ámbito de la consulta

El ámbito lo fijó el corpus antes de la ejecución. Los turnos mixtos aparecen en una fila propia porque la API devuelve un total para toda la petición. El JSON conserva los bloques efectivamente seleccionados, el tamaño del contexto y los tokens de cada llamada.

| Ámbito | Actual | Bloques | Selectivo |
| --- | ---: | ---: | ---: |
| Animales | 8.983 | 35.869 | 12.309 |
| Seguridad Vial | 12.293 | 55.949 | 15.700 |
| Policía Administrativa | 13.518 | 55.459 | 18.756 |
| Seguridad Pública | 8.597 | 36.852 | 12.182 |
| Policía Administrativa y Animales | 4.073 | 17.371 | 6.464 |

### Tokens por consulta

| Consulta | Actual | Bloques | Selectivo |
| --- | ---: | ---: | ---: |
| Gata desaparecida | 4.872 | 18.632 | 6.670 |
| Rectificación a sustracción | 4.111 | 17.237 | 5.639 |
| Permiso internacional sin nacional | 3.942 | 19.897 | 2.986 |
| Permiso nacional aportado | 3.912 | 17.787 | 6.627 |
| Cálculo EMP | 4.439 | 18.265 | 6.087 |
| Reforma interior y título municipal | 6.032 | 19.816 | 8.479 |
| Terraza y reducción exacta | 4.132 | 18.507 | 4.529 |
| Identificación por medios telemáticos | 4.462 | 19.109 | 6.286 |
| Patrimonio y posesión consentida | 4.135 | 17.743 | 5.896 |
| Mercadillo y chip | 4.073 | 17.371 | 6.464 |
| Dron sin ficha específica | 3.354 | 17.136 | 5.748 |

### Lectura de resultados

| Dimensión | Observaciones |
| --- | --- |
| Comprensión | La referencia recuperó la ficha de permisos y los criterios completos de reforma. En Patrimonio llegó a una ficha ajena de permisos. Los modos generativos perdieron detalles al ordenar o revisar varias afirmaciones. |
| Naturalidad | La explicación por bloques sobre la reforma y la selectiva sobre el permiso internacional integraron hechos y criterio en prosa legible. En otros turnos generativos solo sobrevivió una pregunta o una abstención genérica. La referencia fue más fragmentaria y dio más comprobaciones útiles. |
| Precisión jurídica | Los modos generativos se abstuvieron correctamente en el dron. En el traslado tras identificación telemática dieron una explicación con una fuente ajena de Animales. La referencia recuperó el artículo y las condiciones. La revisión con el mismo proveedor puede compartir errores con la generación. |
| Contexto | La referencia mantuvo la rectificación del extravío a sustracción. Los modos generativos admitieron el nuevo hecho en su pregunta, pero omitieron el matiz jurídico. Con el permiso nacional ya aportado quedaron condiciones del artículo 21 sin explicar. |
| Hechos concurrentes | La referencia localizó las dos fichas en mercadillo y chip, aunque dejó sin componer la respuesta para los hechos concretos. Bloques preguntó por ambos responsables y Selectivo se abstuvo. La selección de documentos por sí sola resulta insuficiente para separar las dos respuestas. |
| Motores | Los dos modos generativos seleccionaron el cálculo EMP y repitieron una pregunta sobre la lectura ya facilitada. La prueba determinista del motor muestra el cálculo exacto. Los resultados de la revalidación posterior se registran aparte. |

Los anclajes literales conservaron 9 de 19 párrafos propuestos por Bloques y 9 de 16 por Selectivo. La segunda revisión conservó 5 y 4 respectivamente. Esta pérdida explica parte de la diferencia y muestra que la fiabilidad depende tanto de la recuperación y la verificación como del modelo.

### Revalidación posterior

Tras cerrar el banco, el prototipo reforzó la correspondencia entre conceptos críticos y citas, recuperó unidades de la materia anterior en seguimientos breves y endureció la lectura literal de las entradas de EMP. En el candidato final, ambos modos calcularon **0,03525 mg/L de EMP y 0,43475 mg/L de lectura corregida** para el ticket ficticio de 0,47 mg/L. Consumieron 18.265 tokens por bloques y 6.087 en selectivo. La nueva verificación del traslado selectivo se abstuvo, con 5.130 tokens y sin emitir la cita ajena. La abstención evita atribuir una fuente incorrecta y sigue perdiendo un criterio que existía en la Base.

Pasaron **578 pruebas automatizadas**, la comprobación de contenido y la exportación estática de Pages. Chromium verificó la interfaz a 320, 390 y 1280 píxeles mediante transportes simulados, incluida la sesión Supabase Auth. Las tres revalidaciones anteriores utilizaron Gemini real. Una prueba HTTP adicional desde el adaptador local respondió con un cursor firmado y el cálculo de 0,629 mg/L para un ticket ficticio de 0,68 mg/L. Los resultados se registran aparte del banco congelado.

## Recomendación

Mantener el asistente publicado como referencia y continuar el prototipo **con recuperación selectiva y motores compartidos**. En este banco Selectivo consumió un **67,5 % menos** de tokens que Bloques con una diferencia de un criterio. Los bloques amplios pueden servir para comparar recuperación en laboratorio. El uso operativo exige mejorar el anclaje por afirmación, la recuperación de condiciones y excepciones y la comprobación de la correspondencia entre materia y fuente. Un nuevo banco de reserva debe verificar esas mejoras antes de plantear un relevo o migrar contenidos.

## Uso en local

Instala las dependencias del repositorio. Genera el conocimiento y el paquete aislado con `node scripts/compilar-conocimiento-chatbot.mjs` y `node scripts/empacar-chatbot.mjs`. Quedan disponibles en `work/chatbot-knowledge/` y `work/chatbot-generativo/`.

Para una prueba local con Supabase Auth simulada y Gemini real, inicia el adaptador desde un entorno con la clave autorizada. En otra terminal inicia la interfaz y abre `http://127.0.0.1:3000/chatbot/`.

```bash
NODE_USE_ENV_PROXY=1 node scripts/servir-chatbot-local.mjs --plan-gratuito-confirmado
NEXT_PUBLIC_CHATBOT_LOCAL_URL=http://127.0.0.1:3031/chat ./node_modules/.bin/next dev --hostname 127.0.0.1 --port 3000
```

La exportación estática admite `PAGES_BUILD=true` y `PAGES_BASE_PATH`. Con una función de ensayo separada, los parámetros públicos son `NEXT_PUBLIC_CHATBOT_SUPABASE_URL` y `NEXT_PUBLIC_CHATBOT_SUPABASE_KEY`. La función empaquetada requiere los secretos y el origen de ensayo en `CHATBOT_ALLOWED_ORIGINS`. El endpoint comprueba el token por la API de Supabase Auth y autoriza mediante `app_metadata.base_operativa_ia`. Para probar la rama usa una exportación local, ya que el workflow de Pages existente está destinado a la aplicación publicada.

```bash
NODE_USE_ENV_PROXY=1 node scripts/comparar-chatbot-gemini.mjs \
  --plan-gratuito-confirmado --arquitectura=selectivo --salida=/tmp/chatbot-selectivo.json
```

El banco admite también `--arquitectura=actual` y `--arquitectura=bloques`, y `--casos=ID,ID` para repetir diálogos concretos. Con un 429 registra el estado y se detiene. La ejecución con una cuenta real de Supabase permanece fuera de la validación del prototipo.
