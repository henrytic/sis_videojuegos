# Arquitectura del sistema

## 1. Tecnologías

- Next.js 16 App Router y React 19.
- TypeScript para aplicación web y rutas API.
- Tailwind CSS 4 para estilos.
- Supabase Auth, PostgreSQL, PostgREST, RLS, Storage y pgvector.
- Python 3 para importación, embeddings, ALS y evaluación.
- Steam Web API/IStoreService para descubrimiento y el endpoint público de detalle de tienda para enriquecimiento.

## 2. Límites de confianza

```text
Navegador
  ├─ componentes públicos
  ├─ sesión Supabase en cookies
  └─ fetch same-origin
          │
          ▼
Next.js / Route Handlers
  ├─ valida sesión e inputs
  ├─ no confía en precios/estados del cliente
  └─ llama RPC PostgreSQL con JWT del usuario
          │
          ▼
Supabase
  ├─ Auth
  ├─ RLS por auth.uid()
  ├─ RPC transaccionales
  ├─ catálogo/comercio/eventos/modelos
  └─ pgvector

Workers Python (servidor/administración)
  ├─ sb_secret_ o service_role
  ├─ Steam API key
  ├─ caché local
  └─ escrituras administrativas auditables
```

## 3. Organización del repositorio

- `app/(public)`: home, catálogo y ficha pública.
- `app/(auth)`: login, registro, recuperación y actualización de contraseña.
- `app/(protected)`: onboarding, recomendaciones, carrito, checkout, pedidos, wishlist, biblioteca y perfil.
- `app/api`: fronteras HTTP para Auth, carrito, checkout, interacciones, onboarding y recomendaciones.
- `components`: componentes cliente reutilizables.
- `lib/supabase`: clientes browser, server y admin.
- `lib/catalog`: consultas del catálogo y precios.
- `lib/commerce`: lectura/formato/errores del comercio.
- `lib/recommendations`: contratos, razones y cliente HTTP.
- `scripts`: importación y ML offline.
- `supabase/migrations`: cambios incrementales aplicables a la base existente.
- `types`: tipos manuales compartidos.
- `docs`: documentación de entrega.

## 4. Autenticación SSR

1. El formulario envía correo y contraseña a `POST /api/auth/login`.
2. El Route Handler crea un cliente Supabase SSR y ejecuta `signInWithPassword`.
3. Supabase devuelve tokens y `@supabase/ssr` los escribe en cookies.
4. Se consulta estado de cuenta y cantidad de preferencias.
5. Cuenta inactiva: cierre de sesión y rechazo.
6. Menos de tres señales: redirección a `/onboarding`.
7. Cuenta lista: redirección a recomendaciones o a un `next` same-origin seguro.
8. `proxy.ts` refresca sesión y protege rutas privadas.

## 5. Flujo comercial

```text
Ficha → POST /api/cart → add_product_to_cart()
      → /carrito → get_my_active_cart()
      → /checkout → POST /api/checkout
      → checkout_simulated()
      → order + order_items + payment
      → entitlement + licencia académica + purchase event
      → cart converted → biblioteca/pedido
```

Invariantes:

- Un carrito activo por usuario.
- Un artículo por producto y carrito.
- Un entitlement activo por usuario y juego.
- Totales calculados desde `regional_prices` en PostgreSQL.
- `idempotency_key` impide duplicar una compra por reintento.
- El pago ficticio nunca recibe datos reales dentro de PostgreSQL.

## 6. Flujo de datos Steam

1. `import_steam.py` descubre candidatos.
2. Recupera/carga detalle desde `.cache/steam`.
3. Filtra entradas incompletas y no juegos.
4. Ordena candidatos por relevancia aproximada.
5. Normaliza juego, producto, precio, medios y taxonomías.
6. Registra `steam_game_sources` y `steam_import_runs`.
7. `backfill_cached_catalog.py` reprocesa el caché sin red.

## 7. Recomendación online y offline

- Online: reglas de conocimiento sobre candidatos publicados; responde inmediatamente después del onboarding.
- Offline contenido: embeddings 384D en `game_embeddings`.
- Offline colaborativo: ALS sobre `user_game_interaction_scores`.
- Materialización: `user_recommendations` con componentes y versión.
- Serving: `GET /api/recommendations`, impresiones y atribución por `requestId`.

## 8. Decisiones deliberadas

- País/moneda por defecto: PE/PEN.
- Interfaz inicial en español.
- Pago y licencia simulados.
- Catálogo inicial pequeño antes de escalar a 10 000.
- Explicaciones visibles de recomendaciones.
- Procesos ML batch en Python en vez de entrenar dentro de requests web.
