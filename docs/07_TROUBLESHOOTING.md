# Solución de problemas

## 1. “Mi carrito está vacío” después de agregar

Comprobar en orden:

1. Network: `POST /api/cart` debe ser 200.
2. DB: existe `carts.status=active` para el usuario.
3. DB: existe `cart_items` asociado.
4. Aplicar `202607200003_cart_read_model.sql`.
5. Reiniciar servidor/refrescar schema cache.
6. Revisar log `CART_RPC_FAILED`, `CART_LOOKUP_FAILED` o `CART_ITEMS_FAILED`.

Causa histórica resuelta: join ambiguo entre `products` y `games`. Nunca volver a usar `products(...games(...))` sin hint FK cuando hay relaciones múltiples.

## 2. Login parece no funcionar

- Si la cuenta está confirmada pero tiene menos de tres preferencias, el destino correcto es `/onboarding`.
- Verificar mensaje de `/api/auth/login`.
- Confirmar URL/publishable key del mismo proyecto.
- Reiniciar después de cambiar `.env.local`.
- Revisar Site URL y Redirect URLs en Supabase Auth.
- No usar secret key en cliente.

## 3. Cuenta creada pero no llega correo

- Revisar spam.
- Usar “Reenviar confirmación”.
- Comprobar SMTP/rate limits en Supabase.
- Configurar redirect `/auth/callback?next=/onboarding`.
- No revelar si correos arbitrarios existen.

## 4. RPC no encontrada (`PGRST202`/42883)

- Aplicar migración.
- Verificar firma/nombre exactos.
- Esperar o recargar schema cache de PostgREST.
- Reiniciar aplicación.
- Los fallbacks son temporales; no sustituyen la migración.

## 5. Juego sin plataformas/idiomas/requisitos

La primera versión del importador no normalizaba esos datos. Ejecutar:

```powershell
py -3 scripts/backfill_cached_catalog.py --limit 100
```

Si dice `sin_cache`, volver a importar esos AppIDs o conservar la ausencia explícita.

## 6. No aparecen juegos similares

Comprobar conteo `game_embeddings`. Si es 0:

```powershell
py -3 scripts/generate_embeddings.py --limit 100
```

Confirmar pgvector, modelo/version `gte-small/1` y que los juegos estén publicados.

## 7. Colaborativo no entrena

Mensaje esperado si hay poca actividad: se requieren al menos 2 usuarios y 4 señales positivas. Generar cuentas/interacciones reales o sintéticas claramente etiquetadas.

## 8. Todos ven recomendaciones iguales

- Verificar preferencias por user_id.
- Confirmar mínimo tres señales y `onboarding_completed_at`.
- Probar strategy knowledge primero.
- Confirmar catálogo con géneros/tags.
- Para colaborativo, entrenar y verificar `user_recommendations`.
- Popular fallback es igual por diseño cuando no hay señales.

## 9. Imágenes rotas

- Inspeccionar hostname real.
- Añadirlo a `images.remotePatterns`.
- Añadirlo también a CSP `img-src`.
- Reiniciar por cambio en `next.config.ts`.
- No desactivar optimización global como solución permanente.

## 10. Tráiler no aparece

- Verificar `game_media.media_type=trailer`.
- La muestra observada tenía solo screenshots; Steam no siempre devuelve movies para todos los detalles/locales.
- Confirmar dominio en CSP `media-src`.

## 11. Checkout falla

- Carrito debe contener producto activo con precio PE/PEN.
- Aplicar migraciones de checkout/security.
- Usar tarjeta ficticia documentada, expiración futura e idempotency UUID.
- Verificar cuenta active.
- Revisar códigos normalizados, no exponer error SQL completo.

## 12. 403 INVALID_ORIGIN

- Abrir y llamar usando el mismo host (`localhost` con `localhost`, no mezclar con IP) o verificar proxy inverso.
- `Host`/`X-Forwarded-Host` debe coincidir con host de `Origin`.
- No eliminar la comprobación; ajustar configuración del proxy.

## 13. 401 usando `sb_secret_` en Python

Con nuevas secret keys usar header `apikey`. No enviar `Authorization: Bearer sb_secret_...` como si fuera JWT. `common.py` decide por prefijo: solo valores `eyJ...` reciben Bearer legacy.

## 14. Importador lento/bloqueado

- Disminuir scan-limit.
- Aumentar delay.
- Conservar `.cache/steam`.
- No lanzar procesos paralelos sin rate limiter compartido.
- Revisar `steam_import_runs` y `steam_game_sources.last_error`.
- No imprimir la clave ni URLs con key query completa.

## 15. Datos duplicados

- Revisar índices únicos y parámetros `on_conflict`.
- Slugs incluyen AppID para juegos.
- SKU `STEAM-DEMO-{appid}`.
- Ejecutar scripts idempotentes; no borrar tablas para “arreglar”.

## 16. Mojibake en consola

Los archivos son UTF-8, pero PowerShell puede mostrar `acadÃ©mico`. Configurar terminal UTF-8:

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
```

No regrabar automáticamente todos los archivos basándose solo en una visualización incorrecta de terminal.
