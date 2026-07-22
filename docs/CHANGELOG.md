# Registro de cambios

## 2026-07-22 — Recomendador basado en conocimiento

- Nueva RPC canónica `get_knowledge_recommendations()` sobre todo el catálogo publicado.
- Restricciones de producto, región, moneda, presupuesto, idioma, plataforma, edad, propiedad y ocultamiento.
- Pesos explícitos y explicaciones con componentes y coincidencias concretas.
- API sin límite previo de 300 candidatos.
- Entrenamiento y evaluación reutilizan el mismo score y la misma máscara de elegibilidad.
- Índice parcial para exclusiones por ocultamiento.
- RPC separada de workers para claves `sb_secret_`, sin ampliar el acceso de usuarios autenticados.

## 2026-07-20 — Carrito, catálogo enriquecido y documentación

- Diagnosticado carrito: el ítem existía, la lectura fallaba por relación PostgREST ambigua.
- Relaciones FK explícitas en fallback.
- Nueva RPC `get_my_active_cart()`.
- Errores de carrito visibles/logueados en vez de estados vacíos falsos.
- Idempotency de checkout estable durante reintentos.
- Importador ampliado con regiones, compañías, plataformas, idiomas, modos, características, productos y requisitos.
- Clasificación de modos corregida para usar IDs de categoría de Steam, independiente del idioma; backfill verificado sobre los 100 juegos del demo.
- Nuevo backfill desde cache sin llamadas Steam.
- Ficha con multimedia y metadatos normalizados.
- Documentación completa en `docs`.

## 2026-07-20 — Auth y seguridad

- Login SSR por API.
- Diagnóstico de correo confirmado/cuenta activa/onboarding.
- Reenvío de confirmación.
- Guardado atómico de preferencias.
- Estado de onboarding.
- Guard de cuenta activa para pedidos.
- Validaciones de inputs, same-origin y cabeceras CSP.
- Botón de compra de invitado redirige a login.

## 2026-07-19 — Primera implementación integral

- Marca HENRYTIC STORE GAME.
- Catálogo/importador Steam.
- Carrito, checkout ficticio, pedidos y biblioteca.
- Recomendación knowledge/content/ALS/hybrid.
- Scripts de embeddings, entrenamiento y evaluación.
- Migraciones iniciales incrementales.
