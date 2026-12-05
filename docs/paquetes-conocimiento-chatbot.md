# Paquetes del prototipo generativo

El compilador conserva las 102 fichas validadas del catálogo operativo. Cada ficha mantiene su objeto JSON completo y una ruta de origen. Sus variantes, condiciones, advertencias, excepciones, actuaciones y referencias jurídicas se comprueban contra los archivos fuente con una comparación profunda.

| Bloque | Unidades compiladas | Unidades aptas para contexto |
| --- | ---: | ---: |
| Animales | 19 | 19 |
| Seguridad Vial | 142 | 139 |
| Policía Administrativa | 75 | 75 |
| Seguridad Pública | 18 | 18 |

Una unidad puede ser una ficha completa, un control de Establecimientos, un recorrido de Urbanismo, un concepto de Seguridad Pública o una sección operativa completa de Alcoholemia o VMP. El compilador conserva también las relaciones con medidas, fichas jurídicas auxiliares, artículos, criterios y ayudas. Los cuatro bloques remiten a un único catálogo de fuentes y documentos. Los planes de medidas se enlazan mediante el identificador de ficha o categoría que utiliza el motor de Tráfico.

La preparación de peticiones solo incorpora unidades de contexto. Los árboles históricos de ITV y Seguro y los metadatos visuales de Alcoholemia se conservan en el paquete. El catálogo estructurado de supuestos penales queda disponible para cotejo y uso mediante el motor. Los artículos con texto validado conservan su propio identificador y fuente. Las incidencias documentales registradas siguen visibles y el compilador carece de acceso a la web.

Las fuentes de una unidad proceden de su contenido o del grupo publicado al que pertenece. Un criterio auxiliar puede heredar las fuentes de las fichas que lo enlazan explícitamente. Los auxiliares sin una relación documental conocida quedan sin fuente atribuida. Un enlace en la biblioteca aporta trazabilidad. El soporte operativo sigue dependiendo del contenido compilado que se envía al modelo.

## Reproducción

```bash
node scripts/compilar-conocimiento-chatbot.mjs
node --test tests/chatbot-knowledge.test.mjs
```

El compilador genera cuatro JSON y un archivo común de referencias jurídicas en `work/chatbot-knowledge`. El manifiesto incluye un SHA-256 reproducible del paquete completo. La carpeta de salida queda fuera del control de versiones para que la edición se realice siempre en las fuentes canónicas.

El preparador selecciona el ámbito mediante términos canónicos, equivalencias del asistente y coincidencias por cláusula. Combina las materias con evidencia en un mismo mensaje. En el contexto por bloques intenta cubrir tantos documentos de los ámbitos pertinentes como permita un máximo de 55.000 caracteres. En recuperación selectiva prioriza las unidades concretas con un máximo de 16.000. La unidad que no cabe se omite entera, con un recuento por bloque. Los caracteres miden la carga de contexto. Los tokens efectivos se leen del proveedor.

La recuperación es léxica y local. Puede perder sinónimos imprevistos o confundir coincidencias entre materias. Los resultados detallados del experimento deben leerse junto al contenido enviado y a las comprobaciones del motor.
