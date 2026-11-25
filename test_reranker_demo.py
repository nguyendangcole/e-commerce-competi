import logging
import sys
from backend.app.core.config import Settings
from ai.rag.retrieval.reranker import build_reranker

# Reconfigure stdout to use utf-8
sys.stdout.reconfigure(encoding='utf-8')

logging.basicConfig(level=logging.INFO)

def main():
    print("Initializing reranker (will download weights for bge-reranker-v2-m3 if first run)...")
    
    settings = Settings(knowledge_reranker_enabled=True)
    reranker = build_reranker(settings)
    
    if reranker is None:
        print("Reranker is disabled.")
        return
        
    query = "chính sách đổi trả sản phẩm lỗi"
    documents = [
        "Sản phẩm được bảo hành 12 tháng tại các trung tâm bảo hành của hãng.",
        "Nếu sản phẩm bị lỗi do nhà sản xuất, khách hàng được đổi trả miễn phí trong 7 ngày đầu.",
        "Cửa hàng mở cửa từ 8h sáng đến 10h tối mỗi ngày.",
        "Không hỗ trợ đổi trả nếu sản phẩm đã bị trầy xước do lỗi của người dùng."
    ]
    
    print("\nQuery:", query)
    print("Initial documents:")
    for i, doc in enumerate(documents):
        print(f" {i+1}. {doc}")
        
    print("\nScoring documents...")
    scores = reranker.rerank(query, documents)
    
    results = sorted(zip(documents, scores), key=lambda x: x[1], reverse=True)
    
    print("\nResults after Reranking:")
    for doc, score in results:
        print(f"Score: {score:.4f} | {doc}")

if __name__ == "__main__":
    main()
