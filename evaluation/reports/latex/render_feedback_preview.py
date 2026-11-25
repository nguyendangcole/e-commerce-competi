import matplotlib.pyplot as plt
import os

os.makedirs('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images', exist_ok=True)

def render_feedback_table_1():
    headers = [
        "Evaluation Metric", 
        "E0 (Baseline)", 
        "E1a (Blind)", 
        "E1b (Guided)", 
        "Δ (E1a - E0)", 
        "Δ (E1b - E0)"
    ]
    rows = [
        ["Retrieval Accuracy & Recall", "", "", "", "", ""],
        ["  Micro Hit@1 (Top-1 Accuracy)", "6.29%", "6.24%", "6.44%", "-0.05%", "+0.15%"],
        ["  Micro Hit@3 (Recall@3)", "18.82%", "20.08%", "19.48%", "+1.26%", "+0.66%"],
        ["  Micro Hit@5 (Recall@5)", "26.93%", "27.63%", "27.53%", "+0.70%", "+0.60%"],
        ["  Macro Hit@1 (Balanced / SKU)", "18.02%", "18.79%", "18.29%", "+0.77%", "+0.27%"],
        ["  Macro Hit@5 (Balanced / SKU)", "39.90%", "40.42%", "38.11%", "+0.52%", "-1.79%"],
        ["Ranking Quality", "", "", "", "", ""],
        ["  MRR@5 (Mean Reciprocal Rank)", "0.1333", "0.1371", "0.1369", "+0.0038", "+0.0036"],
        ["  nDCG@5", "0.1668", "0.1716", "0.1711", "+0.0048", "+0.0043"],
        ["Query Counts & Confusion", "", "", "", "", ""],
        ["  Successful Top-1 Queries", "125", "124", "128", "-1 query", "+3 queries"],
        ["  Successful Top-5 Queries", "535", "549", "547", "+14 queries", "+12 queries"],
        ["  Cross-Type Confusion Errors", "313", "282", "298", "-31 (-9.9%)", "-15 (-4.8%)"],
        ["Geometric & Computation", "", "", "", "", ""],
        ["  Retained Garment Area Ratio", "100.0%", "76.25%", "63.63%", "-23.75%", "-36.37%"],
        ["  Mean End-to-End Latency", "42.85 ms", "359.80 ms", "358.48 ms", "+316.9 ms", "+315.6 ms"],
    ]

    fig, ax = plt.subplots(figsize=(9.5, 5.8), dpi=300)
    ax.axis('off')
    tbl = ax.table(cellText=rows, colLabels=headers, loc='center', cellLoc='center')
    tbl.auto_set_font_size(False)
    tbl.set_fontsize(9)
    tbl.scale(1, 1.3)

    for (row, col), cell in tbl.get_celld().items():
        cell.set_facecolor('white')
        cell.set_edgecolor('none')
        if row == 0:
            cell.set_text_props(weight='bold')
            cell.set_edgecolor('black')
            cell.set_linewidth(1.2)
        else:
            r_idx = row - 1
            if rows[r_idx][0] in ["Retrieval Accuracy & Recall", "Ranking Quality", "Query Counts & Confusion", "Geometric & Computation"]:
                cell.set_text_props(weight='bold', style='italic')
                if col == 0:
                    cell.set_text_props(ha='left', weight='bold', style='italic')
            else:
                if col == 0:
                    cell.set_text_props(ha='left')
                val = cell.get_text().get_text()
                if val in ["6.44%", "20.08%", "27.63%", "18.79%", "40.42%", "0.1371", "0.1716", "128", "549", "282", "63.63%", "42.85 ms", "+0.15%", "+1.26%", "+0.70%", "+0.77%", "+0.52%", "+0.0038", "+0.0048", "+3 queries", "+14 queries", "-31 (-9.9%)"]:
                    cell.set_text_props(weight='bold')

    plt.title("Table: Retrieval Benchmark on Customer Feedback Queries (Worst Case, 1,987 Imgs)", fontsize=11, weight='bold', pad=12)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_feedback_overall_benchmark.png', bbox_inches='tight')
    plt.close()

if __name__ == "__main__":
    render_feedback_table_1()
    print("Feedback paper preview generated successfully!")

