# Handoff técnico — HENRYTIC STORE GAME

Última actualización: 2026-07-22. Este documento es el punto de entrada para cualquier desarrollador o nuevo chat que continúe el proyecto.

## 1. Objetivo del sistema

HENRYTIC STORE GAME es un prototipo académico de comercio de videojuegos digitales. Simula catálogo, carrito, pago, pedido, licencia y biblioteca. No vende claves reales ni procesa dinero. Su objetivo académico principal es comparar tres familias de recomendación:

1. Basada en conocimiento: reglas y restricciones declaradas por el usuario.
2. Basada en contenido: embeddings semánticos de los juegos.
3. Filtrado colaborativo: ALS implícito sobre una matriz usuario–juego.

La salida final puede mezclar 35 % conocimiento, 30 % contenido, 25 % colaborativo y 10 % popularidad.

## 2. Estado funcional actual

Funciona:

- Home pública, catálogo, búsqueda, filtros y paginación.
- Registro, confirmación por correo, login SSR, recuperación de contraseña y cierre de sesión.
- Onboarding obligatorio con al menos tres señales.
- Ficha del juego con precio, acciones, advertencia adulta, capturas y metadatos normalizados cuando existan.
- Wishlist, carrito, checkout ficticio, pedidos, entitlement y licencia académica.
- Biblioteca y perfil.
- Eventos de impresión, vista, clic, wishlist, carrito, compra y ocultamiento.
- Recomendación online por conocimiento y fallback popular.
- Scripts de importación Steam, backfill, embeddings, ALS y evaluación.
- RLS, comprobación de cuenta activa, idempotencia y cabeceras web de seguridad.

Estado de datos observado el 2026-07-22:

- 5 118 juegos publicados y 5 118 productos activos.
- 5 118 precios reales activos para Perú/PEN.
- 12 865 relaciones juego–género y 33 513 juego–etiqueta.
- 8 988 relaciones de plataforma, 10 521 de idioma, 9 995 de modo y 23 922 de características.
- El recomendador de conocimiento canónico evalúa todo el catálogo y aplica restricciones mediante `get_knowledge_recommendations()`.
- Todavía existen 0 embeddings y 0 recomendaciones materializadas; contenido/ALS/híbrido son los siguientes pasos.
- 708 capturas.
- 131 relaciones juego–género y 745 juego–etiqueta.
- Antes del backfill: 0 plataformas, 0 idiomas, 0 embeddings y 0 recomendaciones materializadas.
- El backfill nuevo completa plataformas, idiomas, compañías, modos, características, regiones y requisitos usando `.cache/steam`.
- El 20/07/2026 se ejecutó sobre los 100 juegos: 252 relaciones de compañía, 165 de plataforma, 311 de idioma, 239 de modo, 561 de características y 130 requisitos preparados. No faltó ningún archivo de caché.
- Los modos se reconocen por el ID estable de categoría de Steam, no por el texto traducido; esto evita que categorías como `JcJ` se clasifiquen incorrectamente como características.

## 3. Corrección crítica más reciente

El carrito parecía vacío aunque el registro existía. La causa fue un join ambiguo de PostgREST: hay más de una relación entre `products` y `games` (`products.primary_game_id` y `product_games`). La consulta devolvía error, pero el código lo convertía silenciosamente en una lista vacía.

Solución:

- El fallback usa relaciones explícitas como `games!products_primary_game_id_fkey`.
- La migración `202607200003_cart_read_model.sql` crea `get_my_active_cart()`, una vista RPC estable y plana.
- Los errores de lectura ya se muestran como errores; no se presentan como “carrito vacío”.

## 4. Acciones obligatorias después de obtener este código

1. Aplicar todas las migraciones pendientes en orden. La última es `202607220002_knowledge_worker_access.sql`.
2. Reiniciar Next.js.
3. Ejecutar el backfill desde caché:

```powershell
py -3.14 scripts/backfill_cached_catalog.py --limit 10000
```

4. Generar embeddings:

```powershell
py -3.14 scripts/generate_embeddings.py --limit 10000
```

5. Crear varias cuentas de prueba, completar gustos diferentes y producir interacciones.
6. Cuando haya al menos dos usuarios y cuatro señales positivas, entrenar ALS:

```powershell
py -3 scripts/train_recommender.py --top-k 40
py -3 scripts/evaluate_recommender.py --k 10
```

## 5. Orden recomendado para continuar el desarrollo

1. Validar carrito y checkout con una sesión real después de aplicar la última migración.
2. Ejecutar backfill y revisar una ficha de juego con plataformas, compañías y requisitos.
3. Mejorar el importador con sincronización incremental por `last_modified` y pruebas automatizadas.
4. Crear datos de interacción de varios usuarios y validar diferencias entre recomendaciones.
5. Añadir dashboard académico de métricas offline y resultados de experimentos.
6. Añadir administración de catálogo/importaciones.
7. Implementar tests de integración contra un proyecto Supabase separado.

## 6. Documentos relacionados

- [Arquitectura](./01_ARCHITECTURE.md)
- [Base de datos](./02_DATABASE.md)
- [Instalación y operación](./03_SETUP_AND_RUNBOOK.md)
- [Sistemas de recomendación](./04_RECOMMENDERS.md)
- [API y flujos de interfaz](./05_API_AND_UI.md)
- [Seguridad y pruebas](./06_SECURITY_AND_TESTING.md)
- [Solución de problemas](./07_TROUBLESHOOTING.md)
- [Registro de cambios](./CHANGELOG.md)

## 7. Reglas que no deben romperse

- Nunca exponer `STEAM_WEB_API_KEY` ni `SUPABASE_SERVICE_ROLE_KEY`/`sb_secret_` al navegador.
- Nunca usar prefijo `NEXT_PUBLIC_` para secretos.
- Nunca aceptar totales, estados de pago o licencias calculados por el cliente.
- No guardar PAN, CVV ni contraseñas.
- No desactivar RLS para resolver errores de interfaz.
- No volver a ejecutar el SQL monolítico sobre una base existente; usar migraciones incrementales.
- No llamar “filtrado colaborativo” a la suma de interacciones del propio usuario. El colaborativo real debe usar relaciones entre múltiples usuarios e ítems.
- No afirmar que el catálogo son “los más jugados”; es una selección relevante calculada con las señales disponibles.
