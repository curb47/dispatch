-- Enable pgvector extension (requires pgvector/pgvector Docker image)
CREATE EXTENSION IF NOT EXISTS vector;

-- Resource descriptors for semantic search routing.
-- Each agent, workflow, or skill gets one descriptor containing
-- LLM-generated retrieval-optimized text and its embedding vector.
CREATE TABLE IF NOT EXISTS resource_descriptors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  resource_kind TEXT NOT NULL,           -- 'agent' | 'workflow' | 'skill'
  resource_id UUID NOT NULL,             -- FK to the appropriate definition table
  descriptor_text TEXT NOT NULL,          -- LLM-generated capability statements + hypothetical queries
  embedding vector(768) NOT NULL,          -- nomic-embed-text default dimensions
  embedding_model TEXT NOT NULL DEFAULT 'nomic-embed-text',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One descriptor per resource (polymorphic — no FK since resource_id
-- points to different tables depending on resource_kind)
CREATE UNIQUE INDEX IF NOT EXISTS uq_descriptors_resource
  ON resource_descriptors (resource_kind, resource_id);

-- HNSW index for approximate nearest neighbor search (cosine distance)
CREATE INDEX IF NOT EXISTS idx_descriptors_embedding
  ON resource_descriptors USING hnsw (embedding vector_cosine_ops);

-- Tenant filter narrows rows before vector distance calculation
CREATE INDEX IF NOT EXISTS idx_descriptors_tenant
  ON resource_descriptors (tenant_id);
