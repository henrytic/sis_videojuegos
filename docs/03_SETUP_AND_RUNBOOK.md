# Instalación, ejecución y operación

## 1. Requisitos

- Windows/PowerShell en el entorno actual; comandos adaptables a Linux/macOS.
- Node.js compatible con Next.js 16.
- pnpm mediante Corepack.
- Python 3.10+; el entorno observado usa el lanzador `py -3`.
- Proyecto Supabase con el esquema base ya cargado.
- Extensión pgvector habilitada.
- Clave Steam Web API rotada y privada.

## 2. Variables de entorno

Crear `.env.local` desde `.env.example`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
STEAM_WEB_API_KEY=...
```

Reglas:

- Las dos variables `NEXT_PUBLIC_` llegan al navegador y solo deben contener URL y publishable key.
- `SUPABASE_SERVICE_ROLE_KEY` acepta actualmente la nueva secret key aunque conserve el nombre histórico.
- `STEAM_WEB_API_KEY` solo se usa en Python/backend.
- `.env.local` está ignorado por Git.
- Después de cambiar variables hay que reiniciar Next.js.

## 3. Dependencias web

```powershell
corepack enable
pnpm install
pnpm dev
```

Aplicación local: `http://localhost:3000`.

Producción local:

```powershell
pnpm lint
pnpm build
pnpm start
```

## 4. Dependencias Python

```powershell
py -3 -m venv .venv
.venv\Scripts\Activate.ps1
py -3 -m pip install --upgrade pip
py -3 -m pip install -r scripts/requirements.txt
```

Comprobar sintaxis:

```powershell
py -3 -m compileall -q scripts
```

## 5. Migraciones

En Supabase Dashboard → SQL Editor, ejecutar cada archivo pendiente por nombre ascendente. No concatenar la migración del enum con la siguiente si PostgreSQL exige confirmar el nuevo valor antes de usarlo.

Después de cada migración:

1. Confirmar que no hubo error.
2. Refrescar el schema cache si Supabase tarda en reconocer una RPC.
3. Reiniciar `pnpm dev` si cambió una interfaz consumida por Next.js.
4. Probar la ruta afectada.

Última migración esperada: `202607220002_knowledge_worker_access.sql`.

Después de aplicarla y refrescar el schema cache de Supabase, verificar la RPC en
modo de solo lectura:

```powershell
py -3.14 scripts/verify_knowledge_recommender.py
```

La salida informa cuántos juegos son elegibles para un usuario de prueba y valida
orden, ausencia de duplicados y presencia de explicaciones.

## 6. Primera importación Steam

Prueba corta:

```powershell
py -3 scripts/import_steam.py --limit 20 --scan-limit 60 --delay 0.5
```

Demo actual:

```powershell
py -3 scripts/import_steam.py --limit 100 --scan-limit 300 --delay 0.25
```

Escalado gradual:

```powershell
py -3 scripts/import_steam.py --limit 500 --scan-limit 1500 --delay 0.25
```

Importacion masiva recomendada (precios reales PE/PEN y escrituras por lotes):

```powershell
py -3.14 -u scripts/import_steam_bulk.py --limit 5000 --scan-limit 7000 --workers 4 --delay 1.5
```

Despues de validar el lote de 5 000, se puede ampliar el catalogo con otro rango
usando el `cursor_appid` registrado en `steam_import_runs`:

```powershell
py -3.14 -u scripts/import_steam_bulk.py --limit 5000 --scan-limit 7000 --start-appid CURSOR_ANTERIOR --workers 4 --delay 1.5
```

`import_steam_bulk.py` omite juegos de pago cuando Steam no devuelve un precio
real para Peru en PEN. No crea precios sinteticos. Descarga detalles con concurrencia
limitada, conserva `.cache/steam` y normaliza juegos, productos, precios, generos,
categorias, empresas, plataformas, idiomas, modos, caracteristicas, requisitos y medios
mediante escrituras por lotes. Use entre 1 y 8 workers; 4 es el valor recomendado.
`--delay` es un intervalo global entre llamadas, no una pausa independiente por worker;
1.5 segundos es el valor conservador recomendado para cargas prolongadas.

No saltar directamente a 10 000. Medir llamadas, fallos, almacenamiento, tiempo y calidad.

Parámetros:

- `--limit`: máximo final importado, entre 1 y 10 000.
- `--scan-limit`: candidatos cuyo detalle se revisa antes del ranking.
- `--delay`: pausa entre solicitudes no cacheadas.

El script:

- Lee `.env.local`.
- Usa cache `.cache/steam/{appid}.json`.
- Reintenta 429/5xx con backoff.
- Normaliza catálogo y precios.
- Registra ejecución y errores.

## 7. Backfill después de mejorar el normalizador

Cuándo ejecutarlo:

- Después de actualizar `import_game()`.
- Si existen juegos pero faltan plataformas/idiomas/compañías/modos/requisitos.
- Antes de generar embeddings definitivos.

Comando:

```powershell
py -3 scripts/backfill_cached_catalog.py --limit 100
```

El backfill es idempotente y no llama a Steam. Puede repetirse después de mejorar la normalización. Los modos de juego se clasifican por ID de categoría de Steam, por lo que funciona aunque las descripciones del caché estén en español o inglés.

No consume Steam. Relee los archivos cacheados y actualiza Supabase de forma idempotente. Si faltan archivos, informa `sin_cache`.

## 8. Embeddings

Cuándo:

- Después de importar/backfill.
- Cuando cambien título, descripción o taxonomías relevantes.
- Antes de probar similares por contenido.

```powershell
py -3 scripts/generate_embeddings.py --limit 100
```

Escalar luego a 10 000. Descarga `gte-small` la primera vez y puede tardar/usar memoria.

Comprobación esperada: `game_embeddings` debe tener aproximadamente una fila por juego publicado para `model_name=gte-small`, `model_version=1`.

## 9. Generar actividad de prueba

Crear varias cuentas, cada una con preferencias distintas. Para cada cuenta:

1. Completar onboarding.
2. Abrir juegos diferentes.
3. Reproducir tráileres cuando existan.
4. Agregar/quitar wishlist.
5. Agregar/quitar carrito.
6. Realizar alguna compra ficticia.
7. Ocultar recomendaciones irrelevantes.

Sin diversidad de usuarios no puede demostrarse ALS colaborativo.

## 10. Entrenamiento ALS/híbrido

Cuándo:

- Mínimo técnico: 2 usuarios y 4 señales positivas.
- Recomendado para demo: 10+ usuarios y decenas de eventos.
- Después de generar embeddings.

```powershell
py -3 scripts/train_recommender.py --top-k 40
```

Produce:

- Registro en `recommendation_models`.
- Rankings en `user_recommendations`.
- Componentes knowledge/content/collaborative/popularity.
- Expiración de dos días.

## 11. Evaluación

```powershell
py -3 scripts/evaluate_recommender.py --k 10
```

Usa el último ítem positivo nuevo de cada usuario como holdout temporal. El ítem
objetivo, sus exposiciones previas y todos los eventos posteriores se excluyen del
entrenamiento. El script entrena un ALS nuevo en memoria y nunca consulta
`user_recommendations`, evitando que el dato de prueba participe en el modelo evaluado.

Compara popularidad, conocimiento, contenido, colaborativo e híbrido sobre el mismo
split. Reporta Precision@K, Recall@K, NDCG@K, MRR@K y cobertura. La popularidad se
calcula exclusivamente desde el conjunto de entrenamiento y las preferencias explícitas
se filtran por su fecha de creación respecto al holdout. El catálogo y los embeddings
usan su estado actual porque aún no existen snapshots históricos de catálogo. El
protocolo es temporal por usuario, no un único corte cronológico global.

## 12. Pago ficticio

- Éxito: `4242 4242 4242 4242`.
- Rechazo: `4000 0000 0000 0002`.
- Error: `4000 0000 0000 0119`.
- Expiración futura `MM/AA`.
- CVV ficticio de 3–4 dígitos.

No ingresar una tarjeta real. El navegador envía estos valores solo a Next.js; Next.js transforma el número conocido en un outcome y PostgreSQL nunca recibe PAN/CVV.

## 13. Checklist diario de desarrollo

Antes:

- `git status --short`.
- Confirmar migraciones aplicadas.
- Confirmar `.env.local` sin imprimir valores.
- Ejecutar servidor.

Después:

```powershell
pnpm lint
pnpm build
py -3 -m compileall -q scripts
```

Probar manualmente:

- Home/catálogo/ficha.
- Login/logout/onboarding.
- Agregar y quitar carrito.
- Checkout éxito y rechazo.
- Pedido/biblioteca.
- Recomendaciones anónimas y de dos usuarios distintos.

## 14. Despliegue

En Vercel/plataforma:

- Configurar las cuatro variables por entorno.
- Marcar las claves secretas como secretas.
- No subir `.env.local` ni `.cache`.
- Ejecutar migraciones antes de desplegar código que depende de nuevas RPC.
- Ejecutar workers Python fuera del navegador, idealmente como job/cron controlado.
- Revisar logs sin incluir tokens, email completo, PAN/CVV o payloads de Auth.
