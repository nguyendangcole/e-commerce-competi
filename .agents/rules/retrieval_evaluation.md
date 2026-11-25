# Retrieval Evaluation Guidelines: Micro vs Macro (Product-level)

## Core Principles

When evaluating visual search, product retrieval, or multimodal search:

### 1. Two Levels of Evaluation
Always report or remind about **both** perspectives when evaluating retrieval performance:

1. **Query-level Evaluation (Micro Average)**:
   - Pool all test query queries together:
     $$R@K_{\text{micro}} = \frac{\sum \text{hits}}{\sum \text{queries}}$$
   - **Characteristics**: Biased towards products with many test images/queries. If product A has 100 images and product B has 5 images, product A dominates ~95% of the score.

2. **Product-level Evaluation (Macro Average)**:
   - Calculate $Recall@K_p$ separately for each product $p$ that has at least one test image, then average across all eligible products:
     $$R@K_{\text{macro}} = \frac{1}{M}\sum_{p=1}^{M} R@K_p$$
     where $M$ is the count of products having $\ge 1$ test query image.
   - **Characteristics**: Equal weight per product. Exposes whether the model performs consistently across the entire catalog or only excels on a few over-represented items.

### 2. Catalog Distractors (Products without Test Images)
- Products with 0 test images (e.g. Product C) cannot act as test queries ($R@K_p$ is N/A).
- **Crucial Role**: They must remain indexed in Qdrant (or the vector database) as **distractors / negative candidates**. They test the retrieval system's ability to resist false positives.

### 3. Action Trigger
Whenever designing test harnesses, running benchmarks (e.g. `eval_product_50.py`, `run_eval.py`), or analyzing retrieval metrics:
- Always check and remind the user about test set imbalance.
- Provide or recommend both Query-level and Product-level (Macro) Recall@K.
