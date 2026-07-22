# Sistemas de recomendación

## 1. Objetivo académico

Comparar enfoques, resolver cold start y explicar por qué aparece cada juego. Toda respuesta debe excluir juegos ya poseídos u ocultados y respetar publicación/disponibilidad.

## 2. Señales disponibles

Pesos implícitos agregados por trigger:

- impression: +0.05.
- game_view: +0.50.
- search_click: +0.75.
- trailer_play: +1.00.
- wishlist_add: +3.00; wishlist_remove: -2.00.
- cart_add: +5.00; cart_remove: -2.00.
- purchase: +10.00.
- download/play_session: +6.00.
- review_positive: +8.00; review_negative: -5.00.
- refund: -10.00.
- hide_recommendation: -8.00.

Los pesos son hiperparámetros académicos y deben justificarse/evaluarse, no tratarse como verdad universal.

## 3. Basado en conocimiento

### Entrada

- Géneros y tags con peso.
- Plataformas.
- Modos y características.
- Idioma.
- Presupuesto máximo.
- Preferencia de descuentos.
- Juegos comprados/ocultados.

### Restricciones duras actuales

- Juego `published`.
- Producto activo, publicado y comprable en la región del usuario.
- Precio activo en el país y moneda del usuario.
- No comprado.
- No ocultado.
- Precio dentro del mínimo/máximo cuando existe una preferencia.
- Idioma compatible cuando el catálogo declara idiomas.
- Al menos una plataforma elegida compatible cuando el usuario declara plataformas.
- Contenido adulto excluido para menores con fecha de nacimiento conocida.

### Score online actual

`get_knowledge_recommendations()` evalúa todo el catálogo publicado y aplica las
restricciones antes de ordenar. Se combinan pesos explícitos de género y tag con la
relevancia del catálogo, plataforma primaria/secundaria, modos, características y una
bonificación pequeña por descuento. La popularidad normalizada se usa solo como
desempate con peso `0.10`, de modo que no sustituye la afinidad declarada.

La misma RPC es la fuente canónica para serving online, entrenamiento híbrido y
evaluación temporal. El pipeline offline recibe también el conjunto de candidatos
elegibles y no puede reintroducir juegos que incumplen restricciones.

Razones:

- `KNOWLEDGE_GENRE`.
- `KNOWLEDGE_MATCH`.
- `KNOWLEDGE_BUDGET` preparado para explicaciones.
- `POPULAR_FALLBACK` si no hay coincidencia.

`reason_data` conserva componentes, coincidencias concretas y restricciones aplicadas.

## 4. Basado en contenido

### Texto fuente

Actualmente: título + descripción corta + descripción larga, truncado para controlar coste. Debe evolucionar para incluir nombres de géneros, tags, modos, características y compañías.

### Modelo

- `sentence-transformers/thenlper/gte-small`.
- 384 dimensiones.
- Normalización L2.
- Hash del texto para detectar cambios.
- `model_name=gte-small`, `model_version=1`.

### Serving

- `similar_games(source_game_id)` recupera vecinos por distancia coseno.
- Perfil de usuario offline: centroide de vectores de juegos con señales positivas.
- Score contenido: similitud del candidato con el centroide.

### Limitaciones

- Si no se ejecuta `generate_embeddings.py`, la sección de similares queda vacía.
- El texto en varios idiomas puede afectar similitud.
- Un centroide simple no modela múltiples gustos separados; se puede mejorar con clusters de usuario.

## 5. Filtrado colaborativo

### Matriz

Filas: usuarios. Columnas: juegos. Valores: `implicit_score` positivo agregado. Señales negativas se usan para exclusión/penalización online, pero ALS actual entrena con valores positivos.

### Modelo

- Implicit ALS.
- 64 factores.
- Regularización 0.08.
- 20 iteraciones.
- Seed 42.

### Cold start

- Usuario nuevo: conocimiento + popularidad.
- Juego nuevo: conocimiento + contenido + popularidad.
- ALS solo se usa cuando hay suficientes usuarios/eventos.

## 6. Híbrido

Pesos iniciales:

```text
final = 0.35 * knowledge
      + 0.30 * content
      + 0.25 * collaborative
      + 0.10 * popularity
```

Cada componente se normaliza antes de mezclar. `business_score` almacena temporalmente el componente de conocimiento en el pipeline actual; en una evolución conviene añadir `knowledge_score` explícito mediante migración.

La razón visible se elige por el componente dominante, pero `reason_data.components` conserva el desglose completo.

## 7. Materialización y serving

`train_recommender.py` escribe top-K en `user_recommendations` con:

- user/surface/game/rank.
- final score.
- scores componentes.
- source/reason.
- model_id.
- generated_at/expires_at.

`GET /api/recommendations`:

1. Anónimo: RPC popular.
2. Autenticado con materialización vigente: ordena por estrategia solicitada.
3. Sin materialización: calcula conocimiento online.
4. Crea `recommendation_requests`.
5. Inserta `recommendation_impressions`.
6. Devuelve `requestId`, posición, fuente y explicación.

## 8. Superficies

- `home`: descubrimiento general.
- `game_detail`: similares/alternativas.
- `cart`: complementos o alternativas futuras.
- `library`: qué jugar después.
- `search`: re-ranking personalizado futuro.
- `email`: campañas futuras; no enviar sin consentimiento.

## 9. Evaluación offline

Actual:

- Leave-one-out temporal del último ítem positivo nuevo por usuario.
- Entrenamiento ALS aislado dentro de la evaluación, sin leer rankings materializados.
- Eliminación del ítem objetivo y eventos posteriores del conjunto de entrenamiento.
- Comparación de popularidad, conocimiento, contenido, colaborativo e híbrido con el mismo split.
- Precision@K, Recall@K, NDCG@K, MRR@K y cobertura de catálogo.

Pendiente:

- Diversidad intra-lista usando embeddings.
- Novedad/serendipia.
- Popularity bias.
- Métricas separadas cold/warm users.
- Intervalos de confianza.

## 10. Evaluación online/A-B

Tablas ya preparadas:

- `experiments`.
- `experiment_variants`.
- `experiment_assignments`.

Métricas recomendadas:

- CTR de juego por impresión.
- wishlist/cart/purchase por request.
- conversión atribuida.
- hide/refund rate.
- tiempo hasta interacción.

No declarar ganador con muestras mínimas. Registrar modelo, experimento, variante, superficie y posición en cada evento.

## 11. Cómo demostrar que cada cuenta ve algo distinto

1. Crear cuenta A: acción, mundo abierto, un jugador.
2. Crear cuenta B: estrategia, multijugador, cooperativo.
3. Guardar onboarding en ambas.
4. Abrir `/recomendaciones?strategy=knowledge` mediante la UI correspondiente.
5. Comparar títulos y razones.
6. Generar interacciones divergentes.
7. Entrenar ALS.
8. Comparar carrusel colaborativo e híbrido.
9. Verificar en DB que `user_recommendations.user_id` y componentes difieren.

## 12. Riesgos metodológicos

- Pocos usuarios producen resultados colaborativos poco confiables.
- Importación sesgada por ranking de candidatos.
- Eventos repetidos por refresh pueden inflar vistas.
- Comprar en una demo no equivale a preferencia real.
- Métricas sobre usuarios sintéticos deben etiquetarse como simulación.
- No usar datos privados de Steam sin solicitud/consentimiento del usuario.
