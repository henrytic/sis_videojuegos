# Seguridad y estrategia de pruebas

## 1. Secretos

- Publishable key: navegador.
- Secret/service role: solo backend/workers.
- Steam key: solo worker importador.
- `.env.local`, `.cache`, `.venv`, `__pycache__` ignorados.
- Rotar cualquier clave publicada en chat/log/Git.

Con claves `sb_secret_`, los scripts envían `apikey`; solo las claves JWT legacy usan `Authorization: Bearer` como credencial administrativa directa.

## 2. Auth y sesiones

- Login en Route Handler SSR.
- `getUser()` verifica sesión con Auth.
- Cookies gestionadas por `@supabase/ssr`.
- `next` debe comenzar `/` y no `//`.
- Cuenta no activa se cierra/rechaza.
- Reenvío de confirmación con respuesta genérica.
- Password de interfaz: 8–128 caracteres.

## 3. CSRF y origen

Para métodos mutantes `/api/*`, `proxy.ts` compara host de `Origin` con `Host/X-Forwarded-Host`. Los formularios usan JSON same-origin. Mantener cookies SameSite de Supabase.

## 4. RLS

La defensa principal de datos multiusuario es RLS, no filtros de UI. Cada consulta privada debe funcionar aunque un atacante llame PostgREST directamente con su JWT.

Probar siempre:

- Usuario A no lee carrito/pedido/preferencias de B.
- Usuario A no elimina ítem de B.
- Invitado no accede a tablas privadas.
- Cliente no crea pedido ni payment directamente.
- Cuenta suspendida no inserta order.

## 5. Comercio

- Precio/totales calculados en DB.
- Constraints de consistencia de línea/pedido.
- Checkout SECURITY DEFINER acotado y autenticado.
- Idempotency estable durante reintentos.
- Entitlement único parcial.
- No PAN/CVV en DB/logs.
- Snapshots de nombre/email limitados.

## 6. Cabeceras

Configuradas globalmente:

- Content-Security-Policy.
- X-Content-Type-Options nosniff.
- X-Frame-Options DENY.
- Referrer-Policy.
- Permissions-Policy.
- Cross-Origin-Opener-Policy.
- Sin X-Powered-By.

Si se agregan nuevos dominios de imágenes/tráilers, actualizar CSP y `next.config.ts` simultáneamente.

## 7. Validación automatizada disponible

```powershell
pnpm lint
pnpm build
py -3 -m compileall -q scripts
```

Esto valida estilo, tipos, compilación de rutas y sintaxis Python; no reemplaza tests de integración.

## 8. Casos de prueba manuales mínimos

### Auth

- Credenciales inválidas → 401/mensaje genérico.
- Cuenta no confirmada → explicación/reenvío.
- Cuenta válida sin gustos → onboarding.
- Cuenta válida con gustos → destino solicitado.
- Logout → rutas privadas vuelven a login.

### Catálogo

- Página vacía/última paginación.
- Búsqueda con acentos.
- Gratuito/orden reciente.
- Juego sin vídeo/requisitos.
- Warning adulto.

### Carrito

- Añadir desde ficha → aparece en carrito.
- Añadir dos veces → una línea.
- Quitar → desaparece.
- Juego poseído → rechazo.
- Usuario B no ve carrito A.
- Error de lectura → mensaje de error, no “vacío”.

### Checkout

- Éxito → completed, payment succeeded, entitlement, cart converted.
- Decline/error → order cancelled, cart activo.
- Doble click → un pedido.
- Repetir request con misma key → mismo pedido.
- Alterar total en browser → sin efecto.
- Cuenta suspendida → rechazo.

### Recomendaciones

- Anónimo → popular.
- Dos gustos distintos → rankings knowledge distintos.
- Comprado/ocultado → excluido.
- Sin embeddings → fallback sin crash.
- Con embeddings → similares.
- ALS insuficiente → mensaje controlado del script.

## 9. Tests pendientes recomendados

- Vitest para funciones puras y validación.
- Playwright E2E con proyecto Supabase de testing.
- pgTAP para RPC/RLS/constraints.
- pytest + responses para importador y rate limits.
- Dataset mini determinista para ALS/métricas.
- CI que levante Supabase local, migre, seedee y ejecute flujos.

## 10. Logging

Permitido:

- código de error, request ID, tabla/operación, duración, model version.

Evitar:

- secretos, JWT, refresh token, contraseñas, PAN/CVV, payload completo Auth, correos completos, contenido privado.

Los logs actuales del carrito usan códigos como `CART_LOOKUP_FAILED` y `CART_ITEMS_FAILED`, no datos personales.
