# Data Architecture & Hydration Rules: Qdrant + Supabase (RAG & Chat)

## Core Architecture Pattern: Two-Tier Data Store (Search Index + Source of Truth)

Whenever implementing or updating product search, RAG chat, or product-related endpoints:

### 1. Separation of Responsibilities
- **Qdrant (Vector Database / Search Index)**:
  - Stores vectors (image & text embeddings) and stable search metadata (SKU, name, category, color, gender, description).
  - Used strictly for fast similarity search and semantic retrieval.
  - **Do NOT rely on Qdrant for volatile / dynamic data** (e.g., real-time prices, stock levels, flash sales).
- **Supabase / PostgreSQL (Primary Database / Source of Truth)**:
  - Stores transactional and fast-changing business data:
    - Real-time `price`, `sale_price`, `promotions`
    - Real-time inventory: `stock_quantity`, `available_sizes`, warehouse availability
    - Status: `is_active`, `is_discontinued`

### 2. Product Hydration / Enrichment Flow (RAG Chat Pipeline)
When a user asks questions in chat or performs product searches:
1. **Retrieve candidate SKUs**: Query Qdrant to get top-K relevant `ProductHit` (SKUs).
2. **Hydrate from Supabase**: Query Supabase database using `WHERE sku IN (retrieved_skus)` to fetch latest dynamic attributes:
   - Current price & discount
   - Stock availability by size/color
3. **Merge & Contextualize**:
   - Merge Qdrant descriptive metadata with Supabase dynamic pricing/inventory.
   - Inject the combined fresh state into the LLM prompt context.
4. **Answer Generation**:
   - LLM answers with accurate real-time price and stock without hallucinations or stale data.

### 3. Action Trigger
Remind the user and implement this hydration step when:
- Integrating Supabase with the backend.
- Updating `/chat` or `/search` endpoints to support price/inventory queries.
- Designing schema updates or ingestion pipelines.
