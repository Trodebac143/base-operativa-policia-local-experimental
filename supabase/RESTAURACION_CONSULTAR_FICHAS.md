# Despliegue y restauración de `consultar-fichas`

## Correspondencia con GitHub Pages

El código de producción está en `supabase/functions/consultar-fichas/` de este repositorio experimental. `node scripts/empacar-asistente.mjs` copia nueve archivos fuente a `work/asistente/` y genera `catalog-source.json` desde las 102 fichas validadas y las categorías activas. La interfaz de GitHub Pages del mismo repositorio envía `history` y recibe `guided`, `none` o errores tipificados. La función conserva el origen `https://trodebac143.github.io`, comprueba el token contra Supabase Auth en cada petición y exige `app_metadata.base_operativa_ia === true`.

El proveedor configurado por defecto es `gemini` con `gemini-3.1-flash-lite` y `AI_ALLOW_PAID=false`. El adaptador OpenAI existente permanece en el paquete, con el bloqueo de pago previo. Ninguna clave se almacena en Git ni se cambia durante el despliegue.

## Despliegue

1. Verificar el commit experimental, `npm run validar:contenido`, `npm test` y `npm run lint`.
2. Ejecutar `node scripts/empacar-asistente.mjs` y comprobar que el catálogo empaquetado coincide con el publicado en Pages para ese commit.
3. En el proyecto Supabase `fykjtidlqkqmlyiuyugl`, desplegar la función `consultar-fichas` con los diez archivos de `work/asistente/`, `index.mjs` como entrada y **`verify_jwt=false`**. La función realiza su propia autenticación y autorización; cambiar este ajuste alteraría el contrato actual de la clave publicable.
4. Consultar la función desplegada y comparar los diez archivos y el ajuste `verify_jwt` con el paquete local. Verificar versión activa, CORS, 401 sin token, 403 para origen ajeno y permisos antes de cualquier llamada al proveedor.

## Restauración de la versión anterior

La copia íntegra de la **versión 5** anterior al despliegue está en [`rollback/consultar-fichas-v5/`](rollback/consultar-fichas-v5/). Supabase informó el identificador de bundle `75fb9b518b86bb4201a32cbe51fff7d035e8f8280272d07e3c283aa6323be82c` y `verify_jwt=false`.

Si la nueva función falla, volver a desplegar `consultar-fichas` con los nueve archivos de esa carpeta, entrada `index.mjs` y `verify_jwt=false`. El nuevo número de versión de Supabase será posterior al de la versión que se revierte, pero su contenido debe coincidir con la copia de v5. Después, comprobar 401 sin token, 403 por origen ajeno y una consulta autorizada cuando la modalidad gratuita de Gemini esté confirmada. La restauración no requiere tocar los secretos ni la versión estable.
