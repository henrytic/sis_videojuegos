# Base de datos Supabase/PostgreSQL

## 1. Fuente y estrategia de cambios

El esquema inicial fue desplegado desde `supabase_videogame_store_fixed.sql`, ubicado fuera del repositorio web. Ese archivo contiene el esquema completo original y no debe repetirse sobre una base poblada. Todo cambio posterior vive en `supabase/migrations`.

Orden de migraciones del repositorio:

1. `202607190000_recommendation_source.sql`: añade `knowledge_based` al enum de fuentes.
2. `202607190001_henrytic_store.sql`: importaciones Steam, preferencias adicionales, carrito y checkout simulado.
3. `202607200001_auth_onboarding_hardening.sql`: estado de onboarding y guardado atómico.
4. `202607200002_security_guards.sql`: tamaños de snapshots y cuenta activa para pedidos.
5. `202607200003_cart_read_model.sql`: RPC plana de lectura del carrito.
6. `202607220001_knowledge_recommender.sql`: recomendador de conocimiento canónico sobre todo el catálogo.
7. `202607220002_knowledge_worker_access.sql`: acceso exclusivo de workers `service_role` para evaluar usuarios.

## 2. Extensiones y esquemas

- `public`: API de aplicación bajo RLS.
- `private`: helpers SECURITY DEFINER no expuestos como tablas.
- `auth`: administrado por Supabase Auth.
- `storage`: administrado por Supabase Storage.
- `extensions.pgcrypto`: UUID/criptografía.
- `extensions.vector`: pgvector.
- `extensions.pg_trgm`: similitud textual.
- `extensions.unaccent`: búsqueda sin acentos.

## 3. Enumeraciones

- `app_role`: customer, support, catalog_manager, marketing, finance, moderator, recommender_operator, admin.
- `account_state`: active, suspended, banned, deleted.
- `game_status`: draft, in_review, published, delisted, archived.
- `product_status`: draft, active, inactive, retired.
- `product_type`: base_game, edition, dlc, expansion, bundle, soundtrack, upgrade.
- `fulfillment_type`: entitlement, license_key, download, preorder.
- `cart_status`: active, converted, abandoned, expired.
- `order_status`: draft, pending_payment, paid, fulfilling, completed, cancelled, refunded, partially_refunded.
- `payment_status`: created, pending, authorized, succeeded, failed, cancelled, refunded, partially_refunded.
- `entitlement_status`: active, revoked, refunded, expired.
- `interaction_type`: impresión, vistas, búsqueda, tráiler, wishlist, carrito, compra, descarga, juego, reseñas, refund y ocultamiento.
- `recommendation_surface`: home, game_detail, cart, library, search, email.
- `recommendation_source`: collaborative, content, knowledge_based, popular, trending, editorial, exploration, hybrid.
- Otros enums controlan medios, localización, reviews, reportes, modelos, experimentos y notificaciones.

## 4. Identidad y usuarios

### `profiles`

Parte pública del perfil: UUID igual a `auth.users.id`, username, display name, avatar, biografía, visibilidad y timestamps. La migración añade `onboarding_completed_at`.

### `user_private_profiles`

País, idioma, moneda, fecha de nacimiento opcional, zona horaria, personalización, marketing y última actividad. Solo el dueño/personal autorizado debe leerla.

### `user_account_status`

Estado active/suspended/banned/deleted y motivo. El trigger de pedidos y el login impiden comprar con una cuenta no activa.

### `user_roles`

Roles RBAC. Por defecto el trigger de alta asigna `customer`.

### Otras tablas de usuario

- `user_consents`: versión y estado de consentimientos.
- `user_devices`: equipos y hardware; puede alimentar requisitos por conocimiento.
- `notification_preferences`: preferencias de avisos.

## 5. Catálogo

### Maestros

- `countries`, `currencies`, `languages`: referencia regional.
- `companies`: desarrolladores, publishers y estudios.
- `franchises`: sagas.
- `genres`: géneros jerárquicos.
- `tags`: etiquetas flexibles.
- `platforms`: Windows/macOS/Linux y futuras plataformas.
- `game_modes`: un jugador, multijugador, cooperativo, PvP, etc.
- `game_features_catalog`: logros, controles, workshop y otras características.

### `games`

Entidad principal: slug, título, descripciones, estado, lanzamiento, acceso anticipado, free-to-play, contenido adulto, portada, rating, popularidad, metadata JSON, vector de búsqueda y timestamps.

`metadata.steam_appid` enlaza el juego importado sin convertir Steam en proveedor de licencias.

### Relaciones del juego

- `game_localizations`: títulos/descripciones por idioma.
- `game_companies`: compañía + rol.
- `game_genres`: género, primario y peso.
- `game_tags`: etiqueta y relevancia.
- `game_platforms`: plataforma, fecha y cross-play/save.
- `game_languages`: interface/audio/subtitles.
- `game_mode_assignments`: modos.
- `game_feature_assignments`: características.
- `game_age_ratings`: organismos, rating y descriptores.
- `game_system_requirements`: mínimo/recomendado por plataforma.
- `game_media`: portada, fondo, screenshot, tráiler, logo, icono o artwork.
- `game_links`: enlaces externos.
- `game_regions`: disponibilidad regional.

## 6. Productos, precios y marketing

### `products`

SKU vendible asociado opcionalmente a `primary_game_id`. Un juego puede tener varias ediciones/productos. No confundir juego de catálogo con producto comercial.

### Relaciones y disponibilidad

- `product_games`: contenido de productos/bundles.
- `product_platforms`: plataformas del producto.
- `product_regions`: disponibilidad y límites regionales.
- `regional_prices`: precio en unidad mínima. `4999` representa S/ 49.99.
- `price_history`: auditoría automática de cambios.

### Marketing

- `promotions` y `promotion_products`.
- `coupons`, `coupon_products`, `coupon_redemptions`.
- `catalog_collections`, `collection_games`, `collection_products`.

## 7. Preferencias explícitas

- `user_preferred_genres` y `user_preferred_tags`: peso entre -10 y 10.
- `user_platforms`: selección y plataforma primaria.
- `user_preferred_modes`: añadido por migración.
- `user_preferred_features`: añadido por migración.
- `user_price_preferences`: rango, moneda y preferencia por descuentos.

`save_onboarding_preferences()` reemplaza todas las selecciones dentro de una transacción, valida referencias activas y solo marca onboarding completo si quedan al menos tres señales válidas.

## 8. Comercio

### Wishlist y carrito

- `wishlist_items`: usuario + juego, aviso y precio objetivo.
- `carts`: un carrito activo por usuario mediante índice parcial.
- `cart_items`: producto y cantidad; único por carrito/producto.

### Pedido y pago

- `orders`: snapshots regionales y totales consistentes.
- `order_items`: snapshots de SKU, nombre, tipo y precio.
- `payments`: proveedor ficticio/real abstraído; nunca PAN/CVV.
- `payment_events`: webhook/eventos idempotentes.
- `refunds` y `refund_items`.

### Entrega

- `entitlements`: derecho del usuario sobre el juego.
- `license_keys`: soporte futuro para claves cifradas reales; no se usa para Steam en el prototipo.
- `license_allocations`: asignación clave–entitlement.
- `download_assets`, `download_asset_platforms`, `download_events`.

La demo guarda una licencia legible `HTSG-DEMO-...` dentro de metadata del entitlement. Es ficticia.

## 9. Comunidad y operaciones

- `reviews`, `review_votes`, `review_reports`.
- `notifications`.
- `audit_log`.
- `outbox_events`: integración confiable por cambio de estado del pedido.

## 10. Recomendaciones y analítica

- `recommendation_requests`: una solicitud servida, usuario/sesión/superficie/modelo/contexto.
- `recommendation_impressions`: juego, posición, score, fuente y razón.
- `interaction_events`: eventos crudos y contexto de atribución.
- `user_game_interaction_scores`: agregado usuario–juego para ALS.
- `game_play_sessions`: duración de sesiones.
- `game_embeddings`: vector 384D, modelo, hash y texto fuente.
- `user_embeddings`: vector de usuario opcional.
- `game_popularity_daily`: señales agregadas por fecha/región/plataforma.
- `recommendation_models`: registro/versionado/metrics/artifact.
- `recommendation_runs`: ejecuciones y errores.
- `user_recommendations`: ranking materializado y cuatro componentes.
- `experiments`, `experiment_variants`, `experiment_assignments`: A/B testing.

## 11. Importación Steam

- `steam_import_runs`: estado, cursor, contadores, timestamps y error.
- `steam_game_sources`: AppID, juego, `last_modified`, hash y último estado de sincronización.

## 12. Funciones importantes

- `handle_new_user()`: crea perfil privado/público, rol, estado y preferencias de notificación.
- `search_games()`: FTS + trigram.
- `get_or_create_active_cart()`: carrito único.
- `add_product_to_cart()`, `remove_cart_item()`.
- `get_my_active_cart()`: lectura plana sin joins ambiguos.
- `checkout_simulated()`: transacción de compra académica.
- `save_onboarding_preferences()` y `get_my_account_context()`.
- `record_interaction()` y `apply_interaction_score()`.
- `get_knowledge_recommendations()`: ranking por conocimiento con restricciones de catálogo, región y usuario.
- `get_knowledge_recommendations_for_user()`: puente exclusivo para scripts con `service_role`/`sb_secret_`.
- `match_games()`, `similar_games()`, `get_recommendations()`.
- Triggers de rating, historial de precios, `updated_at` y outbox.

## 13. RLS y roles

- Catálogo publicado y precios activos: lectura pública.
- Perfiles privados, preferencias, wishlist, carrito, pedidos, pagos, entitlements y recomendaciones: usuario dueño.
- Escrituras de catálogo: catalog_manager/admin.
- Pedidos: operaciones de backend/RPC; cliente solo lee los propios.
- Modelos y embeddings: recommender_operator/admin/secret backend.
- Helpers `private.*` usan SECURITY DEFINER de forma acotada.

Nunca resolver un error agregando una policy `using (true)` sobre datos privados. Primero identificar JWT, `auth.uid()`, relación FK y operación concreta.
