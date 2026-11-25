#!/usr/bin/env python3
"""Generates an interactive HTML annotation tool for Group B human validation with live images."""
import json
import logging
from pathlib import Path
import pandas as pd

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("gen_tool")

POOL_CSV = Path("evaluation/validation/human_pool_45q.csv")
OUTPUT_HTML = Path("evaluation/validation/human_annotation_tool.html")

def main():
    if not POOL_CSV.exists():
        raise FileNotFoundError(f"Missing {POOL_CSV}")

    df = pd.read_csv(POOL_CSV)
    logger.info(f"Loaded {len(df)} pool items across {df['query_id'].nunique()} queries.")

    queries_data = []
    for qid, group in df.groupby("query_id", sort=False):
        first = group.iloc[0]
        items = []
        for _, row in group.iterrows():
            items.append({
                "sku": str(row["sku"]),
                "product_name": str(row["product_name"]),
                "image_url": str(row["image_url"]) if pd.notna(row["image_url"]) else "",
                "product_type": str(row["product_type"]) if pd.notna(row["product_type"]) else "",
                "collection": str(row["collection"]) if pd.notna(row["collection"]) else "",
                "color": str(row["color"]) if pd.notna(row["color"]) else "",
                "material": str(row["material"]) if pd.notna(row["material"]) else "",
                "price_vnd": float(row["price_vnd"]) if pd.notna(row["price_vnd"]) else 0.0,
                "features": str(row["features"]) if pd.notna(row["features"]) else "",
                "in_e0": bool(row["in_e0_top10"]),
                "in_e1": bool(row["in_e1_top10"]),
                "preliminary_grade": int(row["preliminary_grade"]) if pd.notna(row["preliminary_grade"]) else 0,
            })
        queries_data.append({
            "query_id": qid,
            "scenario": first["scenario"],
            "sub_scenario": first["sub_scenario"],
            "intent_id": first["intent_id"],
            "query": first["query"],
            "candidates": items,
        })

    data_json = json.dumps(queries_data, ensure_ascii=False)

    html_template = """<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YODY Group B — Human Validation Tool (45 Queries)</title>
  <style>
    :root {
      --primary: #2563eb;
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --text-muted: #64748b;
      --grade2: #16a34a;
      --grade1: #d97706;
      --grade0: #dc2626;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      padding-bottom: 80px;
    }
    header.sticky-header {
      position: sticky;
      top: 0;
      z-index: 100;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--border);
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 4px rgba(0,0,0,0.04);
    }
    .header-title h1 { font-size: 18px; font-weight: 700; color: #1e3a8a; }
    .header-title p { font-size: 12px; color: var(--text-muted); }
    .header-actions { display: flex; gap: 10px; align-items: center; }
    .btn {
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: white;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .btn:hover { background: #f1f5f9; }
    .btn-primary { background: #2563eb; color: white; border-color: #2563eb; }
    .btn-primary:hover { background: #1d4ed8; }
    .btn-success { background: #16a34a; color: white; border-color: #16a34a; }
    .btn-success:hover { background: #15803d; }
    .progress-bar-wrap {
      width: 180px;
      height: 8px;
      background: #e2e8f0;
      border-radius: 4px;
      overflow: hidden;
      display: inline-block;
      vertical-align: middle;
      margin-right: 8px;
    }
    .progress-bar { height: 100%; background: #16a34a; width: 0%; transition: width 0.3s ease; }
    .container { max-width: 1400px; margin: 24px auto; padding: 0 20px; }
    .instructions-box {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-left: 4px solid #3b82f6;
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 24px;
      font-size: 13px;
    }
    .instructions-box h3 { margin-bottom: 6px; color: #1e40af; font-size: 14px; }
    .filter-pills { display: flex; gap: 8px; margin-bottom: 20px; }
    .pill {
      padding: 6px 14px;
      border-radius: 20px;
      background: #e2e8f0;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      color: #475569;
    }
    .pill.active { background: #2563eb; color: white; }
    .query-section {
      background: white;
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-bottom: 28px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.05);
      overflow: hidden;
    }
    .query-header {
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
      padding: 14px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .query-info { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
    .badge-scenario {
      background: #dbeafe;
      color: #1e40af;
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .query-text { font-size: 16px; font-weight: 700; color: #0f172a; }
    .candidate-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
      gap: 16px;
      padding: 20px;
    }
    .candidate-card {
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #fff;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .candidate-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 4px 12px rgba(0,0,0,0.08);
    }
    .img-wrap {
      width: 100%;
      height: 250px;
      background: #f1f5f9;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .img-wrap img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.25s ease;
    }
    .img-wrap:hover img { transform: scale(1.05); }
    .pipeline-tags {
      position: absolute;
      top: 8px;
      left: 8px;
      display: flex;
      gap: 4px;
    }
    .tag {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 3px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    }
    .tag-e0 { background: #0284c7; color: white; }
    .tag-e1 { background: #7c3aed; color: white; }
    .card-body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      flex-grow: 1;
    }
    .card-sku { font-size: 11px; font-weight: bold; color: var(--text-muted); }
    .card-title {
      font-size: 13px;
      font-weight: 600;
      margin: 4px 0 8px 0;
      min-height: 36px;
      line-height: 1.3;
      color: #1e293b;
    }
    .card-meta {
      font-size: 11px;
      color: #64748b;
      margin-bottom: 12px;
      line-height: 1.4;
      flex-grow: 1;
    }
    .rating-row {
      display: flex;
      gap: 6px;
      padding-top: 10px;
      border-top: 1px solid #f1f5f9;
    }
    .rate-btn {
      flex: 1;
      padding: 8px 4px;
      font-size: 11px;
      font-weight: 700;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: #f8fafc;
      color: #475569;
      cursor: pointer;
      text-align: center;
      transition: all 0.15s ease;
    }
    .rate-btn:hover { background: #f1f5f9; }
    .rate-btn.selected-2 { background: var(--grade2); color: white; border-color: var(--grade2); }
    .rate-btn.selected-1 { background: var(--grade1); color: white; border-color: var(--grade1); }
    .rate-btn.selected-0 { background: var(--grade0); color: white; border-color: var(--grade0); }
  </style>
</head>
<body>

  <header class="sticky-header">
    <div class="header-title">
      <h1>👗 YODY Fashion Group B — Human Validation Tool</h1>
      <p>45 đại diện ngẫu nhiên (Occasion, Style, Sensory) • 558 sản phẩm ứng viên từ Top-10</p>
    </div>
    <div class="header-actions">
      <div>
        <div class="progress-bar-wrap"><div class="progress-bar" id="progBar"></div></div>
        <span style="font-size:12px; font-weight:600;" id="progText">0 / 558</span>
      </div>
      <button class="btn btn-success" onclick="exportAnnotationsCSV()">📥 Xuất CSV</button>
      <button class="btn btn-primary" onclick="exportAnnotationsJSON()">📥 Xuất JSON</button>
    </div>
  </header>

  <div class="container">
    <div class="instructions-box">
      <h3>📋 Tiêu chí chấm điểm dành cho nhóm (ESCI 3-Grade Standard):</h3>
      <p>Mỗi sản phẩm bên dưới được tìm thấy bởi hệ thống <strong>E0 (SigLIP thuần)</strong> hoặc <strong>E1 (Multi-Query RRF)</strong> cho câu query tương ứng. Hãy nhìn <strong>ẢNH THỰC TẾ</strong> và metadata để click chấm:</p>
      <ul style="margin-left: 20px; margin-top: 6px; line-height: 1.6;">
        <li><strong style="color:#16a34a;">Grade 2 (Rất hợp / Exact Match):</strong> Sản phẩm chuẩn chỉnh cho ngữ cảnh (Ví dụ: phỏng vấn &rarr; Áo sơ mi/quần âu đứng đắn; chạy bộ &rarr; Áo thể thao thoáng khí).</li>
        <li><strong style="color:#d97706;">Grade 1 (Tạm ổn / Versatile Match):</strong> Sản phẩm mặc được linh hoạt trong bối cảnh đó dù không phải chuẩn tuyệt đối (Ví dụ: Áo polo trơn lịch sự đi phỏng vấn; quần short khaki đi dã ngoại).</li>
        <li><strong style="color:#dc2626;">Grade 0 (Không hợp / Irrelevant):</strong> Hoàn toàn lạc quẻ, sai phong cách hoặc sai công năng (Ví dụ: Quần nỉ mùa đông cho trời nắng hè; đồ ngủ pijama đi họp).</li>
      </ul>
    </div>

    <div class="filter-pills">
      <div class="pill active" onclick="filterScenario('all', this)">Tất cả (45 Queries)</div>
      <div class="pill" onclick="filterScenario('B1_occasion', this)">B1: Occasion (15 Queries)</div>
      <div class="pill" onclick="filterScenario('B2_style', this)">B2: Style (15 Queries)</div>
      <div class="pill" onclick="filterScenario('B3_sensory', this)">B3: Sensory (15 Queries)</div>
    </div>

    <div id="queryList"></div>
  </div>

  <script>
    const DATA = __DATA_JSON__;
    let annotations = JSON.parse(localStorage.getItem('yody_group_b_annotations') || '{}');

    function saveState() {
      localStorage.setItem('yody_group_b_annotations', JSON.stringify(annotations));
      updateProgress();
    }

    function setGrade(queryId, sku, grade) {
      const key = queryId + '::' + sku;
      if (annotations[key] === grade) {
        delete annotations[key];
      } else {
        annotations[key] = grade;
      }
      saveState();
      renderCardGrade(queryId, sku);
    }

    function renderCardGrade(queryId, sku) {
      const key = queryId + '::' + sku;
      const current = annotations[key];
      const card = document.getElementById('card-' + queryId + '-' + sku);
      if (!card) return;
      const btns = card.querySelectorAll('.rate-btn');
      btns.forEach(b => {
        b.className = 'rate-btn';
        const g = parseInt(b.dataset.grade);
        if (current !== undefined && current === g) {
          b.classList.add('selected-' + g);
        }
      });
    }

    function updateProgress() {
      let total = 0;
      DATA.forEach(q => total += q.candidates.length);
      const count = Object.keys(annotations).length;
      const pct = total > 0 ? (count / total) * 100 : 0;
      document.getElementById('progBar').style.width = pct + '%';
      document.getElementById('progText').innerText = count + ' / ' + total + ' (' + Math.round(pct) + '%)';
    }

    function filterScenario(sc, el) {
      document.querySelectorAll('.filter-pills .pill').forEach(p => p.classList.remove('active'));
      el.classList.add('active');
      document.querySelectorAll('.query-section').forEach(sec => {
        if (sc === 'all' || sec.dataset.scenario === sc) {
          sec.style.display = 'block';
        } else {
          sec.style.display = 'none';
        }
      });
    }

    function renderAll() {
      const list = document.getElementById('queryList');
      list.innerHTML = '';

      DATA.forEach((q, qIdx) => {
        const sec = document.createElement('div');
        sec.className = 'query-section';
        sec.dataset.scenario = q.scenario;

        let gridHtml = '';
        q.candidates.forEach(c => {
          const key = q.query_id + '::' + c.sku;
          const grade = annotations[key];
          const imgTag = c.image_url ?
            `<img src="${c.image_url}" alt="${c.sku}" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='https://via.placeholder.com/260x240?text=No+Image';" />` :
            `<div style="color:#94a3b8;font-size:12px;">Chưa có ảnh</div>`;

          const g2Class = grade === 2 ? 'rate-btn selected-2' : 'rate-btn';
          const g1Class = grade === 1 ? 'rate-btn selected-1' : 'rate-btn';
          const g0Class = grade === 0 ? 'rate-btn selected-0' : 'rate-btn';

          const priceStr = c.price_vnd > 0 ? Number(c.price_vnd).toLocaleString('vi-VN') + ' đ' : '';

          gridHtml += `
            <div class="candidate-card" id="card-${q.query_id}-${c.sku}">
              <div class="img-wrap">
                ${imgTag}
                <div class="pipeline-tags">
                  ${c.in_e0 ? '<span class="tag tag-e0">E0 (Dense)</span>' : ''}
                  ${c.in_e1 ? '<span class="tag tag-e1">E1 (RRF)</span>' : ''}
                </div>
              </div>
              <div class="card-body">
                <div class="card-sku">SKU: ${c.sku}</div>
                <div class="card-title" title="${c.product_name}">${c.product_name}</div>
                <div class="card-meta">
                  <strong>Loại:</strong> ${c.product_type} ${c.collection ? '| <strong>Bộ:</strong> ' + c.collection : ''}<br/>
                  <strong>Chất liệu:</strong> ${c.material || 'N/A'} | <strong>Màu:</strong> ${c.color || 'N/A'}<br/>
                  ${priceStr ? '<strong>Giá:</strong> ' + priceStr + '<br/>' : ''}
                  <strong>Tính năng:</strong> ${c.features || 'Standard'}
                </div>
                <div class="rating-row">
                  <button class="${g2Class}" data-grade="2" onclick="setGrade('${q.query_id}', '${c.sku}', 2)">2: Rất hợp</button>
                  <button class="${g1Class}" data-grade="1" onclick="setGrade('${q.query_id}', '${c.sku}', 1)">1: Tạm ổn</button>
                  <button class="${g0Class}" data-grade="0" onclick="setGrade('${q.query_id}', '${c.sku}', 0)">0: Lệch</button>
                </div>
              </div>
            </div>
          `;
        });

        sec.innerHTML = `
          <div class="query-header">
            <div class="query-info">
              <span class="badge-scenario">${q.scenario} • ${q.sub_scenario}</span>
              <span style="font-size:12px;color:#64748b;font-weight:600;">[${q.query_id}]</span>
              <span class="query-text">"${q.query}"</span>
            </div>
          </div>
          <div class="candidate-grid">${gridHtml}</div>
        `;
        list.appendChild(sec);
      });
      updateProgress();
    }

    function exportAnnotationsJSON() {
      const blob = new Blob([JSON.stringify(annotations, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'yody_group_b_human_annotations.json';
      a.click();
    }

    function exportAnnotationsCSV() {
      let csv = 'query_id,sku,human_grade\\n';
      for (const [key, grade] of Object.entries(annotations)) {
        const parts = key.split('::');
        csv += parts[0] + ',' + parts[1] + ',' + grade + '\\n';
      }
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'yody_group_b_human_annotations.csv';
      a.click();
    }

    renderAll();
  </script>
</body>
</html>
"""
    final_html = html_template.replace("__DATA_JSON__", data_json)
    with open(OUTPUT_HTML, "w", encoding="utf-8") as f:
        f.write(final_html)

    logger.info(f"Generated {OUTPUT_HTML} ({len(final_html)} bytes)")

if __name__ == "__main__":
    main()
