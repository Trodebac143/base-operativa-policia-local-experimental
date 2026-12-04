# Piloto de asistente de fichas

El piloto se publica en el repositorio independiente `Trodebac143/base-operativa-policia-local-experimental`. Añade una conversación a Inicio. La búsqueda rápida, los módulos, las fichas y la Biblioteca siguen disponibles. La integración original partió de la versión 0.14.1, commit `d56b6ce34bd4a077e9e95f15ffa6cc5f66c16586`.

## Flujo y alcance

- El empaquetado lee el índice generado con el proceso habitual de mantenimiento. Incluye los casos validados que abre la vista principal de la Base y extrae su ID, título, categoría y palabras clave. Tras actualizar el contenido, valida y vuelve a empaquetar y desplegar la función junto con la versión correspondiente de la interfaz.
- El adaptador Gemini clasifica los hechos y devuelve una selección estructurada. La función valida los IDs contra el índice y convierte las solicitudes de aclaración en preguntas predefinidas. La interfaz abre cada ficha en la vista original, con sus fuentes y su lógica existente. Las sugerencias pueden ser imprecisas.
- Ante una consulta de alcoholemia, la interfaz ofrece la calculadora existente. Si identifica una sola lectura en mg/L, la precarga para que el usuario revise y confirme los datos. Esta derivación se resuelve en el navegador.
- Cuando no encuentra una ficha, el asistente lo indica para el ámbito de su catálogo. Las herramientas y los flujos guiados conservan su acceso propio y ejecutan sus decisiones con la lógica validada de la Base.
- La conversación admite hasta seis mensajes de 600 caracteres. La sesión y los mensajes se mantienen en memoria de la página. El navegador envía los mensajes a Supabase y Gemini recibe los hechos y el índice público. Trabaja únicamente con supuestos ficticios y documentación pública.

## Acceso y configuración

1. Compila o arranca la aplicación con `NEXT_PUBLIC_IA_SUPABASE_KEY` configurada con la clave **publicable** de `base-operativa-ia`. Si falta la variable, la aplicación inicia con la interfaz tradicional. El proyecto de Supabase que utiliza el cliente está fijado en `app/assistant.tsx`.
2. El administrador del proyecto habilita una cuenta individual de Supabase Auth con correo y contraseña. Asigna `base_operativa_ia: true` en los metadatos de aplicación con una operación administrativa autorizada de Supabase Auth. Una cuenta autenticada sin ese permiso recibe 403. Para revocar el permiso, elimina dicho atributo de los metadatos de aplicación.
3. La función lee `GEMINI_API_KEY` del entorno de Supabase. `GEMINI_MODEL` permite cambiar el modelo y por defecto usa `gemini-3.1-flash-lite`. Confirma la modalidad gratuita de la clave antes de usar el piloto. La implementación no contrata servicios. El proveedor se sustituye proporcionando a `createHandler` una función `select(turns, catalog)` con el mismo formato de selección.
4. Si necesitas ejecutar el piloto en otro origen, configura `IA_ALLOWED_ORIGINS` con los orígenes completos separados por comas. Por defecto están permitidos `http://localhost:3000` y `http://localhost:5173`. Para probar el exportado con un servidor local en el puerto 3000, abre exactamente `http://localhost:3000`.

La función verifica la sesión enviando el token a Supabase Auth en cada petición. Rechaza tokens inválidos, sesiones anónimas y usuarios sin el permiso administrativo. Usa esta verificación con `verify_jwt=false` para delegar la validación del token de usuario a Auth. El preflight de CORS solo negocia acceso desde el navegador. El control de frecuencia es por usuario e instancia, con un intervalo de tres segundos.

## Preparación y despliegue de la Edge Function

```bash
npm ci
npm run validar:contenido
node scripts/empacar-asistente.mjs
```

El directorio ignorado `work/asistente/` contiene `index.mjs`, `core.mjs`, `assistant-contract.mjs`, `provider.mjs`, `provider-http.mjs`, `gemini.mjs`, `openai.mjs`, `retrieval.mjs`, `assistant-topics.mjs` y `catalog-source.json`. Despliega esos diez archivos como la Edge Function `consultar-fichas` en el proyecto `fykjtidlqkqmlyiuyugl`, con `index.mjs` como entrada y `verify_jwt=false`. La función valida cada token en Supabase Auth y comprueba el permiso en `app_metadata`; su configuración conserva el proveedor predeterminado Gemini 3.1 Flash-Lite y bloquea los proveedores que requieren pago salvo autorización explícita. La función `gemini-connection-test` sirve para el diagnóstico independiente y mantiene su autenticación de servicio.

## Validación y estado

- `npm run probar:contenido` comprueba el contenido operativo y ejecuta la suite de la Base.
- `node --test tests/asistente-ia.test.mjs` comprueba selección, ausencia de ficha, aclaración, autenticación, permisos, origen, límites de entrada y rechazo de referencias inventadas. Usa un proveedor simulado.
- Se comprobó el exportado estático con la interfaz piloto habilitada y Chromium a 360 y 1280 píxeles. Con Auth y la Edge Function simulados, el navegador recorrió la aclaración, la apertura de la ficha ITV con una fuente jurídica y el aviso para un supuesto fuera del catálogo.
- En Supabase, el diagnóstico existente devolvió 401 sin credencial de servicio. La función del piloto devolvió 401 sin sesión y con un token inválido, 204 al preflight del origen local permitido y 403 a un origen ajeno. Estos resultados comprueban las barreras de entrada desplegadas.
- El 04/12/2026 se realizaron peticiones reales a Gemini 3.1 Flash-Lite, incluidas concurrencia, aclaración, rectificación y abstención. Véase [la auditoría real](auditoria-gemini-real-2026-12-04.md). Sigue pendiente confirmar la modalidad gratuita del proyecto Google y desplegar la Edge Function actualizada para comprobarla con una cuenta piloto desde la interfaz pública.
