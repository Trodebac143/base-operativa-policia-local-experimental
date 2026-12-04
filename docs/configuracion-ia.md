# Configuración de IA en Supabase

El backend multiproveedor de `consultar-fichas` se mantiene en la rama `backend/consultar-fichas` de `Trodebac143/base-operativa-policia-local-experimental`. La rama `main` de ese repositorio conserva la automatización de Pages. La interfaz y el contenido operativo proceden de `experimental/ia-gemini` del repositorio original. La base de esta actualización fue el backend v4 publicado desde `757bc1d`.

## Selección y restauración

En **Supabase → proyecto base-operativa-ia → Edge Functions → Secrets**, configura estos valores. Los tres primeros tienen los valores iniciales indicados cuando no están definidos.

| Variable | Valor inicial | Uso |
| --- | --- | --- |
| `AI_PROVIDER` | `gemini` | Proveedor. Los adaptadores implementados son `gemini` y `openai`. |
| `AI_MODEL` | `gemini-3.1-flash-lite` | Debe pertenecer a la lista del proveedor seleccionado. |
| `AI_ALLOW_PAID` | `false` | Admite exactamente `false` o `true`. Conserva `false` para el piloto. |
| `GEMINI_API_KEY` | Se conserva el secreto existente. | Credencial de Gemini. |
| `OPENAI_API_KEY` | No se necesita en el piloto. | Solo se consulta si se selecciona un modelo OpenAI y se habilita expresamente el modo de pago. |

Google ofrece modalidad gratuita para los modelos admitidos `gemini-3.1-flash-lite` y `gemini-3.5-flash-lite`. Para probar el segundo, confirma primero que el proyecto de Google sigue en esa modalidad y cambia solo `AI_MODEL`. Para restaurar el piloto, establece `AI_PROVIDER=gemini`, `AI_MODEL=gemini-3.1-flash-lite` y `AI_ALLOW_PAID=false`. Cuando estos tres valores están ausentes se aplican los mismos valores por defecto. Los cambios se hacen en Supabase. [Precios de Gemini](https://ai.google.dev/gemini-api/docs/pricing) · [Secretos de Edge Functions](https://supabase.com/docs/guides/functions/secrets)

El adaptador OpenAI admite `gpt-4.1-mini` y `gpt-4o-mini` mediante Responses API con salida estructurada estricta. Requeriría autorización expresa del propietario, `AI_PROVIDER=openai`, uno de esos modelos, `AI_ALLOW_PAID=true` y una clave válida en `OPENAI_API_KEY`. Durante la implementación se probó solo con respuestas simuladas. [Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs)

`AI_ALLOW_PAID` es un control interno. La facturación y las cuotas de la cuenta se comprueban en el proveedor. Una clave de Gemini con facturación activa puede consumir cuota de pago aunque el modelo figure en la modalidad gratuita. La función devuelve un error de cuota sin cambiar de proveedor o modelo. Conserva el límite por usuario e instancia, el límite de contexto, un máximo de 512 tokens de salida y un timeout de 20 segundos por llamada al modelo.

## Comprobar el modelo activo sin consumir cuota

Envía una petición **POST** a `https://fykjtidlqkqmlyiuyugl.supabase.co/functions/v1/consultar-fichas` con `Content-Type: application/json`, la clave publicable en `apikey` y el token de sesión de un usuario piloto autorizado en `Authorization: Bearer …`. El cuerpo es:

```json
{"operation":"provider_status"}
```

Con la configuración inicial devuelve:

```json
{"provider":"gemini","model":"gemini-3.1-flash-lite","allowPaid":false}
```

La función verifica la sesión y el permiso antes de consultar la configuración. La respuesta indica la configuración efectiva del backend y omite las credenciales. Un error 503 con `assistant_configuration` indica una combinación no admitida, un proveedor de pago deshabilitado o una credencial ausente. Usa un token de sesión temporal sin compartirlo ni registrarlo.

## Reproducir el paquete de la función

1. Desde este repositorio y esta rama, ejecuta `node --test tests/*.test.mjs` con Node 24.
2. Genera el índice desde la rama experimental del repositorio original mediante `node scripts/empacar-asistente.mjs`. Para reproducir la primera publicación multiproveedor usa el commit `757bc1debf65d70add6b5c63421f761bd460c9e0` del repositorio original. El índice resultante está en `work/asistente/catalog-source.json`.
3. Desde el repositorio de este backend, ejecuta `node scripts/empacar-consultar-fichas.mjs /ruta/al/catalog-source.json`. El directorio ignorado `work/consultar-fichas/` contiene la entrada `index.mjs`, sus dependencias y el índice generado.
4. Despliega esos archivos en `consultar-fichas`. Conserva `verify_jwt=false` en la pasarela y la comprobación de cada token mediante Supabase Auth dentro de la función, incluido el permiso `base_operativa_ia`. Para revertir el código, despliega el paquete anterior a partir del commit de origen indicado en el primer párrafo y su índice.

La batería [consultas-ficticias.json](../tests/consultas-ficticias.json) permite repetir los mismos casos al comparar modelos. Reinicia la conversación entre casos y registra aparte la ficha, la aclaración, las fuentes y el estado de cuota. Usa exclusivamente datos ficticios y fuentes públicas.
