import matplotlib.pyplot as plt
import os

os.makedirs('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images', exist_ok=True)

def render_taxonomy_overview():
    headers = ["Outcome Tier", "Taxonomy Category", "Query Count", "Ratio (%)"]
    rows = [
        ["Tier 1: Top-1 Correct", "S1: Disentanglement (Rescued from E0)", "946", "13.0%"],
        ["", "S2 & S3: Multi-View MaxSim & Silhouette Match", "1,861", "25.5%"],
        ["", "Subtotal: Hit@1 Success", "2,807", "38.5%"],
        ["Tier 2: Near-Miss", "F0: Rank 2-5 Near-Miss (ΔCosine ≤ 0.02)", "1,871", "25.6%"],
        ["", "Cumulative: Hit@5 Success", "4,678", "64.1%"],
        ["Tier 3: Outside Top-5", "F1: Fine-Grained Sibling SKU Confusion", "1,418", "19.4% (54.2% of F)"],
        ["", "F2: Missing Studio Color Variant (Asymmetry)", "618", "8.5% (23.6% of F)"],
        ["", "F3: Intra-Category Sub-Type Ambiguity", "412", "5.6% (15.7% of F)"],
        ["", "F4: Auxiliary Items / Severe Occlusion", "94", "1.3% (3.6% of F)"],
        ["", "F5: Extreme Zoom / Macro / Back Pose", "75", "1.0% (2.9% of F)"],
        ["", "Subtotal: Hard Failures (Outside Top-5)", "2,617", "35.9%"],
        ["Total Testset", "Complete Evaluation Queries", "7,295", "100.0%"]
    ]

    fig, ax = plt.subplots(figsize=(9, 4.8), dpi=300)
    ax.axis('off')
    tbl = ax.table(cellText=rows, colLabels=headers, loc='center', cellLoc='center')
    tbl.auto_set_font_size(False)
    tbl.set_fontsize(8.5)
    tbl.scale(1, 1.25)

    for (row, col), cell in tbl.get_celld().items():
        cell.set_facecolor('white')
        cell.set_edgecolor('none')
        if row == 0:
            cell.set_text_props(weight='bold')
            cell.set_edgecolor('black')
            cell.set_linewidth(1.2)
        else:
            r_idx = row - 1
            if col == 1:
                cell.set_text_props(ha='left')
            if "Subtotal" in rows[r_idx][1] or "Cumulative" in rows[r_idx][1] or "Total Testset" in rows[r_idx][0]:
                cell.set_text_props(weight='bold')
                if "Total Testset" in rows[r_idx][0]:
                    cell.set_edgecolor('black')
                    cell.set_linewidth(1.0)

    plt.title("Table: Hierarchical Decomposition of Retrieval Outcomes (E1b, 7,295 Queries)", fontsize=10.5, weight='bold', pad=12)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_taxonomy_overview.png', bbox_inches='tight')
    plt.close()

if __name__ == "__main__":
    render_taxonomy_overview()
    print("Taxonomy overview preview generated!")

