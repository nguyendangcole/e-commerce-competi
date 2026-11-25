import matplotlib.pyplot as plt
import os

os.makedirs('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images', exist_ok=True)

# Paper Style: Pure monochrome / classic publication style
def render_paper_tables():
    # Table 1: Overall
    headers = [
        "Evaluation Metric", 
        "E0 (Baseline)", 
        "E1a (Blind)", 
        "E1b (Guided)", 
        "E2b (SAM 2)", 
        "Δ (E2b - E0)", 
        "Δ (E1b - E0)"
    ]
    rows = [
        ["Retrieval Accuracy & Recall", "", "", "", "", "", ""],
        ["  Micro Hit@1 (Top-1 Accuracy)", "29.20%", "31.46%", "38.48%", "33.15%", "+3.95%", "+9.28%"],
        ["  Micro Hit@3 (Recall@3)", "45.21%", "47.13%", "56.56%", "50.09%", "+4.88%", "+11.35%"],
        ["  Micro Hit@5 (Recall@5)", "53.02%", "54.61%", "64.13%", "57.46%", "+4.44%", "+11.11%"],
        ["  Macro Hit@1 (Balanced / SKU)", "29.77%", "32.48%", "40.18%", "33.88%", "+4.11%", "+10.41%"],
        ["  Macro Hit@5 (Balanced / SKU)", "53.65%", "55.34%", "65.13%", "57.76%", "+4.11%", "+11.48%"],
        ["Ranking Quality", "", "", "", "", "", ""],
        ["  MRR@5 (Mean Reciprocal Rank)", "0.3797", "0.4000", "0.4812", "0.4228", "+0.0431", "+0.1015"],
        ["  nDCG@5", "0.4171", "0.4364", "0.5212", "0.4607", "+0.0436", "+0.1041"],
        ["Query Counts & Confusion", "", "", "", "", "", ""],
        ["  Successful Top-1 Queries", "2,130", "2,295", "2,807", "2,418", "+288", "+677"],
        ["  Successful Top-5 Queries", "3,868", "3,984", "4,678", "4,192", "+324", "+810"],
        ["  Cross-Type Confusion Errors", "2,002", "2,003", "1,142", "1,401", "-601 (-30%)", "-860 (-43%)"],
        ["Geometric & Computation", "", "", "", "", "", ""],
        ["  Retained Garment Area Ratio", "100.0%", "61.44%", "38.31%", "27.11%", "-72.89%", "-61.69%"],
        ["  Mean End-to-End Latency", "48.70 ms", "285.94 ms", "284.16 ms", "589.50 ms", "+540.8 ms", "+235.5 ms"],
    ]

    fig, ax = plt.subplots(figsize=(10, 5.8), dpi=300)
    ax.axis('off')
    tbl = ax.table(cellText=rows, colLabels=headers, loc='center', cellLoc='center')
    tbl.auto_set_font_size(False)
    tbl.set_fontsize(9)
    tbl.scale(1, 1.3)

    # Style classic booktabs: toprule, midrule, bottomrule, no vertical lines
    for (row, col), cell in tbl.get_celld().items():
        cell.set_facecolor('white')
        cell.set_edgecolor('none')  # no vertical lines
        if row == 0:
            cell.set_text_props(weight='bold')
            # draw top border and bottom border of header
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
                # bold the best values
                val = cell.get_text().get_text()
                if val in ["38.48%", "56.56%", "64.13%", "40.18%", "65.13%", "0.4812", "0.5212", "2,807", "4,678", "1,142", "27.11%", "48.70 ms", "+9.28%", "+11.35%", "+11.11%", "+10.41%", "+11.48%", "+0.1015", "+0.1041", "+677", "+810", "-860 (-43%)"]:
                    cell.set_text_props(weight='bold')

    plt.title("Table 1: Multi-view retrieval benchmark on 7,295 query images (Paper Style)", fontsize=11, weight='bold', pad=12)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_1_overall_benchmark.png', bbox_inches='tight')
    plt.close()

if __name__ == "__main__":
    render_paper_tables()
    print("Paper-style preview generated!")

