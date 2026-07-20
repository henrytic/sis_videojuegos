# HENRYTIC STORE GAME

Prototipo académico de tienda digital con Next.js 16, Supabase y recomendación basada en conocimiento, contenido, filtrado colaborativo e híbrido.

> Para continuar el desarrollo desde otra sesión o chat, empezar por [docs/00_HANDOFF.md](docs/00_HANDOFF.md). Allí se enlaza la arquitectura, base de datos, runbook, recomendadores, API, seguridad y troubleshooting.

## Puesta en marcha

1. Copia `.env.example` a `.env.local` y configura Supabase. Genera una clave nueva de Steam y guárdala únicamente como `STEAM_WEB_API_KEY`; nunca uses el prefijo `NEXT_PUBLIC_`.
2. Aplica en orden las migraciones de `supabase/migrations` sobre la base existente. No vuelvas a ejecutar el SQL monolítico original.
3. Ejecuta `pnpm install` y `pnpm dev`.

La aplicación usa Perú, español y PEN inicialmente. Los pagos y licencias son simulaciones académicas, no ventas ni claves reales de Steam.

Después de una actualización, aplica solamente las migraciones que todavía no hayas ejecutado. Las migraciones `202607200001_auth_onboarding_hardening.sql` y `202607200002_security_guards.sql` hacen atómico el onboarding, registran su finalización y bloquean pedidos de cuentas inactivas.

## Flujo de acceso

- Una cuenta confirmada inicia sesión mediante `/api/auth/login`, que establece la sesión SSR y comprueba el estado de la cuenta.
- Si tiene menos de tres preferencias válidas, se dirige a `/onboarding`; esto no significa que la sesión haya fallado.
- Al guardar el onboarding, cada cuenta recibe puntuaciones distintas según sus propios géneros, etiquetas, plataformas, modos, características, idioma y presupuesto.
- Carrito, checkout, pedidos, wishlist, biblioteca y recomendaciones privadas requieren sesión.

## Catálogo Steam

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r scripts/requirements.txt
python scripts/import_steam.py --limit 500 --scan-limit 1500 --delay 0.25
```

El importador guarda caché en `.cache/steam`, registra cada ejecución, aplica reintentos exponenciales y es idempotente. Valida primero 500 juegos y escala gradualmente hasta 10 000. `--scan-limit` controla los candidatos enriquecidos antes de ordenarlos por relevancia.

## Recomendadores offline

```powershell
python scripts/generate_embeddings.py --limit 10000
python scripts/train_recommender.py --top-k 40
python scripts/evaluate_recommender.py --k 10
```

- Conocimiento: preferencias explícitas y restricciones de plataforma, idioma y presupuesto.
- Contenido: `gte-small`, 384 dimensiones y similitud coseno con pgvector.
- Colaborativo: ALS implícito sobre señales usuario–juego.
- Híbrido: 35 % conocimiento, 30 % contenido, 25 % colaborativo y 10 % popularidad.

ALS requiere al menos dos usuarios y cuatro señales positivas. Antes se utiliza el fallback de conocimiento y popularidad.

## Tarjetas ficticias

- `4242 4242 4242 4242`: éxito.
- `4000 0000 0000 0002`: rechazo.
- `4000 0000 0000 0119`: error técnico.

Usa una fecha `MM/AA` y CVV ficticio. El número y CVV nunca se almacenan ni se envían a Supabase.

## Verificación

```powershell
pnpm lint
pnpm build
python -m compileall -q scripts
```

## Docker y Dokploy

La imagen contiene únicamente la aplicación web. Supabase sigue siendo un
servicio externo y los procesos Python de importación/entrenamiento se ejecutan
como tareas separadas.

Para probar en Docker Desktop desde PowerShell:

```powershell
docker compose --env-file .env.local up --build -d
docker compose ps
```

La aplicación queda disponible en `http://localhost:3000` y su comprobación de
salud en `http://localhost:3000/api/health`. Para detenerla:

```powershell
docker compose down
```

En Dokploy se puede desplegar el repositorio mediante Docker Compose usando
`compose.yaml`, o mediante el `Dockerfile` exponiendo el puerto `3000`. Configura
las cuatro variables de `.env.example`. Las variables `NEXT_PUBLIC_*` deben
existir también como argumentos de compilación, ya que Next.js las incorpora al
bundle durante el build; `SUPABASE_SERVICE_ROLE_KEY` y `STEAM_WEB_API_KEY` solo
deben configurarse en tiempo de ejecución. La ruta de health check es
`/api/health`.
