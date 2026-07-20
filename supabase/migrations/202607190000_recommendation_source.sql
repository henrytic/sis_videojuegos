-- Enum values must be committed before later migrations use them.
alter type public.recommendation_source add value if not exists 'knowledge_based';
