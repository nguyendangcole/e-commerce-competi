import os
import matplotlib.pyplot as plt

os.makedirs('evaluation/reports/latex/images', exist_ok=True)

def render_table_text_group_a():
    headers = [
        "Scenario",
        "Mô tả Truy vấn",
        "Số câu",
        "Hit@1",
        "Hit@5",
        "Hit@10",
        "MRR",
        "nDCG@10",
        "Recall@10",
        "Precision@10",
    ]
    rows = [
        ["S1 (Category)", "Direct Category Search", "50", "62.00%", "98.00%", "100.00% ★", "0.7520", "0.6345", "42.39% ★", "66.80%"],
        ["S2 (Attribute)", "Structural Attribute", "50", "54.00%", "82.00%", "94.00%", "0.6568", "0.4710", "32.97%", "52.80%"],
        ["S3 (Multi-Attr)", "Multi-Attribute (>=3)", "50", "44.00%", "88.00%", "96.00%", "0.6303", "0.4555", "29.56%", "45.40%"],
        ["S4 (Color)", "Color / Color Family", "50", "88.00% ★", "100.00% ★", "100.00% ★", "0.9317 ★", "0.8449 ★", "26.84%", "76.80% ★"],
        ["S5 (Material)", "Material / Fabric Search", "50", "44.00%", "82.00%", "90.00%", "0.5954", "0.4728", "22.36%", "34.60%"],
        ["[ TỔNG THỂ ]", "Group A (Direct Search)", "250", "58.40%", "90.00%", "96.00%", "0.7132", "0.5758", "30.82%", "55.28%"],
    ]

    fig, ax = plt.subplots(figsize=(11.5, 3.8), dpi=250)
    ax.axis('off')

    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9.0)
    table.scale(1, 1.45)

    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#B0BEC5')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#263238')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif row == len(rows):
            cell.set_facecolor('#ECEFF1')
            cell.get_text().set_fontweight('bold')
        elif "★" in cell.get_text().get_text():
            cell.set_facecolor('#E8F5E9')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1B5E20')

    plt.title(
        "YODY Text-only Retrieval Benchmark (Group A: S1–S5, 250 Queries, 1,182 SKUs)\nModel: FashionSigLIP + Qdrant MaxSim | Mean Latency: 35.2 ms",
        fontsize=11, fontweight='bold', pad=14, color='#1A237E'
    )

    out_path = 'evaluation/reports/latex/images/table_text_group_a_preview.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Rendered: {out_path}")

if __name__ == "__main__":
    render_table_text_group_a()

