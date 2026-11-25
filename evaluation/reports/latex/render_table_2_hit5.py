import matplotlib.pyplot as plt
import os

os.makedirs('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images', exist_ok=True)

def render_table_2_hit1_hit5():
    headers = [
        "Category", "Queries", 
        "E0 (Hit@1)", "E1a (Hit@1)", "E1b (Hit@1)", "E2b (Hit@1)",
        "E0 (Hit@5)", "E1a (Hit@5)", "E1b (Hit@5)", "E2b (Hit@5)"
    ]
    rows = [
        ["Tops", "4,868", "28.84%", "31.74%", "39.73%", "34.10%", "52.44%", "54.40%", "65.84%", "58.85%"],
        ["Bottoms", "1,788", "26.12%", "26.12%", "32.66%", "27.46%", "50.11%", "50.95%", "58.45%", "50.73%"],
        ["Full body", "581", "39.93%", "44.41%", "44.92%", "40.96%", "63.17%", "64.37%", "64.89%", "63.51%"],
        ["Accessories", "58", "46.55%", "43.10%", "48.28%", "50.00%", "89.66%", "87.93%", "87.93%", "87.93%"],
        ["Overall Testset", "7,295", "29.20%", "31.46%", "38.48%", "33.15%", "53.02%", "54.61%", "64.13%", "57.46%"],
    ]

    fig, ax = plt.subplots(figsize=(11, 2.8), dpi=300)
    ax.axis('off')
    tbl = ax.table(cellText=rows, colLabels=headers, loc='center', cellLoc='center')
    tbl.auto_set_font_size(False)
    tbl.set_fontsize(9)
    tbl.scale(1, 1.4)

    for (row, col), cell in tbl.get_celld().items():
        cell.set_facecolor('white')
        cell.set_edgecolor('none')
        if row == 0:
            cell.set_text_props(weight='bold')
            cell.set_edgecolor('black')
            cell.set_linewidth(1.2)
        elif row == len(rows):
            cell.set_text_props(weight='bold')
            cell.set_edgecolor('black')
            cell.set_linewidth(1.0)
            if col == 0:
                cell.set_text_props(ha='left', weight='bold')
        else:
            if col == 0:
                cell.set_text_props(ha='left')
            val = cell.get_text().get_text()
            if val in ["39.73%", "32.66%", "44.92%", "50.00%", "38.48%", "65.84%", "58.45%", "64.89%", "89.66%", "64.13%"]:
                cell.set_text_props(weight='bold')

    plt.title("Table 2: Category Breakdown (Hit@1 and Hit@5 Comparison)", fontsize=11, weight='bold', pad=12)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_2_category_breakdown.png', bbox_inches='tight')
    plt.close()

if __name__ == "__main__":
    render_table_2_hit1_hit5()
    print("Table 2 (Hit@1 & Hit@5) generated!")

