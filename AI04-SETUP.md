# AI-04 — Product / Qdrant Schema

## Final contract

Collection: `product_embeddings`

Named vectors:

- `image_vector`: size `768`, distance `Cosine`
- `text_vector`: size `768`, distance `Cosine`

Embedding model: `Marqo/marqo-fashionSigLIP`

One Qdrant point represents one catalog product/article.

## Payload mapping from catalog_final.csv

| CSV column | Qdrant payload |
|---|---|
| sku | sku |
| caption_en | caption |
| article_id | article_id |
| product_code | product_code |
| prod_name | prod_name |
| product_type_name | product_type |
| product_group_name | product_group |
| graphical_appearance_name | pattern |
| colour_group_name | color |
| perceived_colour_master_name | color_master |
| department_name | department |
| index_name | index_name |
| index_group_name | target_group |
| section_name | section |
| garment_group_name | garment_group |
| detail_desc | description |
| duong_dan_anh | image_path |

Notes:

- Do not add `brand`: the current CSV does not provide it.
- Do not store a fabricated `gender`. Keep `target_group` from `index_group_name`.
  Query-understanding code may normalize a user gender intent to a target-group filter later.
- Qdrant point id uses numeric `article_id`; the original string remains in payload.

## Initialize the collection

Start Qdrant first:

```powershell
docker compose up -d qdrant
```

Then:

```powershell
python scripts/init_qdrant.py
```

Expected:

```text
Created collection: product_embeddings
Named vectors: image_vector=768, text_vector=768
Distance: Cosine
```

Running the command again is safe and prints that the collection already exists.

Only use this command if you intentionally want to delete all points and rebuild the collection:

```powershell
python scripts/init_qdrant.py --recreate
```

## Verify

```powershell
python scripts/check_qdrant.py
```

or inspect Qdrant directly:

```powershell
Invoke-RestMethod http://localhost:6333/collections/product_embeddings | ConvertTo-Json -Depth 10
```

## Unit test

```powershell
python -m pytest tests/database/test_qdrant_schema.py -q
```

AI-04 stops at defining and materializing the collection/schema. Product embedding,
indexing, upsert, and retrieval are later tickets.
