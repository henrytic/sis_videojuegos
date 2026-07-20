# API, rutas y flujos de interfaz

## 1. Rutas públicas

### `/`

Home con marca, CTA, juegos destacados y recomendaciones populares/personalizadas.

### `/catalogo`

Parámetros:

- `q`: búsqueda.
- `page`: página desde 1.
- `free=1`: gratuitos.
- `sort=popular|new`.

### `/juegos/[slug]`

Ficha, precio PEN, advertencia adulta, wishlist/ocultar, carrito, multimedia, taxonomías, requisitos y similares.

Un invitado nunca ve una acción directa de compra: ve enlace de login con `next` seguro.

## 2. Auth

- `/registro`: alta Supabase con metadata y términos.
- `/login`: login; si ya existe sesión redirige.
- `/recuperar-password`: solicita correo.
- `/auth/callback`: intercambia PKCE code por sesión.
- `/actualizar-password`: nueva contraseña.

### `POST /api/auth/login`

Entrada:

```json
{"email":"...","password":"...","next":"/juegos/slug"}
```

Salida exitosa:

```json
{"ok":true,"next":"/onboarding"}
```

Errores públicos normalizados; no revela si un correo cualquiera existe salvo el caso legítimo de confirmación retornado por Supabase durante login.

### `POST /api/auth/resend-confirmation`

Siempre devuelve respuesta genérica para evitar enumeración.

## 3. Rutas protegidas

- `/onboarding`.
- `/recomendaciones`.
- `/wishlist`.
- `/carrito`.
- `/checkout`.
- `/pedidos` y `/pedidos/[id]`.
- `/biblioteca`.
- `/perfil`.

`app/(protected)/layout.tsx` rechaza sin usuario. `proxy.ts` además fuerza onboarding antes del resto de áreas privadas.

## 4. Onboarding

### `POST /api/onboarding`

Entrada:

```json
{
  "genreIds": ["uuid"],
  "tagIds": ["uuid"],
  "platformIds": ["uuid"],
  "modeIds": ["uuid"],
  "featureIds": ["uuid"],
  "preferredMaxMinor": 15000,
  "preferredLanguageCode": "es",
  "prefersDiscounts": true
}
```

Mínimo total: tres selecciones. La RPC atómica valida que los UUID existan y estén activos.

## 5. Carrito

### `POST /api/cart`

Entrada: `productId`. Requiere sesión, UUID válido y producto activo/no poseído. La RPC crea/recupera carrito e inserta el producto. Después registra `cart_add`.

### `DELETE /api/cart`

Entrada: `cartItemId`. Solo elimina un ítem perteneciente al carrito del usuario y registra `cart_remove`.

### Lectura

`getActiveCart()` usa `get_my_active_cart()`. La RPC retorna filas planas y evita ambigüedades entre FKs. Mientras una instalación no tenga la migración, existe fallback con relaciones PostgREST explícitas.

## 6. Checkout

### `POST /api/checkout`

Entrada browser:

```json
{
  "cardNumber":"4242424242424242",
  "expiry":"12/30",
  "cvv":"123",
  "billingName":"Jugador",
  "idempotencyKey":"uuid-v4"
}
```

Next.js:

1. Verifica sesión.
2. Solo acepta tres tarjetas ficticias documentadas.
3. Valida expiración, CVV ficticio, nombre e idempotency UUID.
4. Convierte PAN ficticio en `success|declined|error`.
5. No envía PAN/CVV a Supabase.

PostgreSQL recalcula productos y precios, crea snapshots, pago y fulfillment. La misma clave idempotente devuelve el pedido previo.

## 7. Interacciones

### `POST /api/interactions`

Entrada: tipo, game/product, surface, position, requestId y context. La DB solo admite eventos de cliente incluidos en `private.is_client_interaction`; purchase/refund requieren un proceso confiable.

## 8. Recomendaciones

### `GET /api/recommendations`

Parámetros:

- `surface`, validada contra enum.
- `limit`, 1–40.
- `strategy=hybrid|knowledge|content|collaborative|popular`.

Respuesta:

```json
{
  "requestId":"uuid|null",
  "items":[{
    "gameId":"uuid",
    "slug":"...",
    "title":"...",
    "score":0.82,
    "source":"knowledge_based",
    "reasonCode":"KNOWLEDGE_GENRE",
    "reason":"Coincide con tus géneros favoritos",
    "position":1
  }]
}
```

## 9. Componentes clave

- `AuthForm`: login/registro/recovery.
- `OnboardingForm`: preferencias explícitas.
- `GameCard`: tarjeta y atribución de clic recomendado.
- `GameActions`: wishlist/no recomendar.
- `AddToCartButton`: control Auth + add.
- `CheckoutForm`: simulador e idempotency estable.
- `RecommendationStrip`: fetch por estrategia.
- `MainNav`: navegación sensible a sesión.
- `MatureWarning`: confirmación local de contenido adulto.

## 10. Estados vacíos y errores

Principio obligatorio: distinguir estas situaciones:

- Vacío legítimo: no existe carrito/lista/pedido.
- Error de consulta: mostrar aviso reintentable y log con código técnico.
- No autorizado: redirigir/login o 401.
- Migración faltante: fallback temporal y documentación.
- Datos incompletos Steam: mostrar ausencia, no inventar.

El bug del carrito ocurrió por violar este principio: un error se transformó en `[]`.
