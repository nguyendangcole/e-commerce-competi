import matplotlib.pyplot as plt
import os

os.makedirs('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images', exist_ok=True)

# 1. Table 1: Overall Performance
def render_table_1():
    headers = [
        "Chỉ số Đánh giá (Metric)", 
        "E0 (Baseline)", 
        "E1a (Blind)", 
        "E1b (Guided)", 
        "E2b (SAM 2)", 
        "Δ (E2b - E0)", 
        "Δ (E1b - E0)"
    ]
    rows = [
        ["[ Retrieval Accuracy ]", "", "", "", "", "", ""],
        ["Micro Hit@1 (Top-1 Acc)", "29.20%", "31.46%", "38.48% ★", "33.15%", "+3.95%", "+9.28%"],
        ["Micro Hit@3 (Recall@3)", "45.21%", "47.13%", "56.56% ★", "50.09%", "+4.88%", "+11.35%"],
        ["Micro Hit@5 (Recall@5)", "53.02%", "54.61%", "64.13% ★", "57.46%", "+4.44%", "+11.11%"],
        ["Macro Hit@1 (Balanced)", "29.77%", "32.48%", "40.18% ★", "33.88%", "+4.11%", "+10.41%"],
        ["Macro Hit@5 (Balanced)", "53.65%", "55.34%", "65.13% ★", "57.76%", "+4.11%", "+11.48%"],
        ["[ Ranking Quality ]", "", "", "", "", "", ""],
        ["MRR@5", "0.3797", "0.4000", "0.4812 ★", "0.4228", "+0.0431", "+0.1015"],
        ["nDCG@5", "0.4171", "0.4364", "0.5212 ★", "0.4607", "+0.0436", "+0.1041"],
        ["[ Counts & Errors ]", "", "", "", "", "", ""],
        ["Số ảnh Đúng Top-1", "2,130", "2,295", "2,807 ★", "2,418", "+288", "+677"],
        ["Số ảnh Đúng Top-5", "3,868", "3,984", "4,678 ★", "4,192", "+324", "+810"],
        ["Nhầm chéo loại đồ", "2,002", "2,003", "1,142 ★", "1,401", "-601 (-30%)", "-860 (-43%)"],
        ["[ Computation & Area ]", "", "", "", "", "", ""],
        ["Tỷ lệ diện tích giữ lại", "100.0%", "61.44%", "38.31%", "27.11% ★", "-72.89%", "-61.69%"],
        ["Độ trễ TB (ms / ảnh)", "48.70 ms ★", "285.94 ms", "284.16 ms", "589.50 ms", "+540.8 ms", "+235.5 ms"],
    ]

    fig, ax = plt.subplots(figsize=(10.5, 6.2), dpi=250)
    ax.axis('off')
    
    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9.5)
    table.scale(1, 1.35)
    
    # Style like LaTeX booktabs
    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#DDDDDD')
        cell.set_linewidth(0.5)
        if row == 0:
            cell.set_text_props(weight='bold', color='white')
            cell.set_facecolor('#1F2937')
            cell.set_linewidth(1.5)
        elif rows[row-1][0].startswith("["):
            cell.set_text_props(weight='bold', color='#1E3A8A')
            cell.set_facecolor('#F0F4F8')
            cell.set_linewidth(1.0)
        else:
            if col == 0:
                cell.set_text_props(ha='left')
            if "★" in cell.get_text().get_text():
                cell.set_text_props(weight='bold', color='#166534')
                cell.set_facecolor('#DCFCE7')
            elif row % 2 == 1:
                cell.set_facecolor('#FAFAFA')

    plt.title("Table 1: YODY Multi-View Retrieval Benchmark (7,295 Queries)", fontsize=13, weight='bold', pad=15)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_1_overall_benchmark.png', bbox_inches='tight')
    plt.close()

# 2. Table 2: Category Breakdown
def render_table_2():
    headers = [
        "Category", "Số ảnh", 
        "E0 (Hit@1)", "E1a (Hit@1)", "E1b (Hit@1)", "E2b (Hit@1)",
        "E0 (MRR@5)", "E1a (MRR@5)", "E1b (MRR@5)", "E2b (MRR@5)"
    ]
    rows = [
        ["Tops (Áo)", "4,868", "28.84%", "31.74%", "39.73% ★", "34.10%", "0.3760", "0.4020", "0.4956 ★", "0.4349"],
        ["Bottoms (Quần/Váy)", "1,788", "26.12%", "26.12%", "32.66% ★", "27.46%", "0.3443", "0.3476", "0.4211 ★", "0.3571"],
        ["Full body (Đầm/Bộ)", "581", "39.93%", "44.41%", "44.92% ★", "40.96%", "0.4919", "0.5224", "0.5280 ★", "0.5004"],
        ["Accessories (Phụ kiện)", "58", "46.55%", "43.10%", "48.28%", "50.00% ★", "0.6557", "0.6256", "0.6586", "0.6629 ★"],
        ["[ Toàn bộ Testset ]", "7,295", "29.20%", "31.46%", "38.48% ★", "33.15%", "0.3797", "0.4000", "0.4812 ★", "0.4228"],
    ]

    fig, ax = plt.subplots(figsize=(11, 2.8), dpi=250)
    ax.axis('off')
    
    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9.5)
    table.scale(1, 1.45)
    
    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#DDDDDD')
        cell.set_linewidth(0.5)
        if row == 0:
            cell.set_text_props(weight='bold', color='white')
            cell.set_facecolor('#1F2937')
        elif row == len(rows):
            cell.set_text_props(weight='bold', color='#1E3A8A')
            cell.set_facecolor('#F0F4F8')
        else:
            if col == 0:
                cell.set_text_props(ha='left', weight='bold')
            if "★" in cell.get_text().get_text():
                cell.set_text_props(weight='bold', color='#166534')
                cell.set_facecolor('#DCFCE7')
            elif row % 2 == 1:
                cell.set_facecolor('#FAFAFA')

    plt.title("Table 2: Retrieval Performance Breakdown by Garment Category", fontsize=13, weight='bold', pad=15)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_2_category_breakdown.png', bbox_inches='tight')
    plt.close()

# 3. Table 3: Transition & Ensemble
def render_table_3():
    headers = [
        "Cặp Đối chiếu", 
        "Fail → Correct\n(Cứu sống)", 
        "Correct → Correct\n(Giữ vững)", 
        "Correct → Fail\n(Tụt hạng)", 
        "Fail → Fail\n(Cùng sai)", 
        "Tăng ròng Top-1\n(Net Gain)"
    ]
    rows = [
        ["E0 → E1a (DINO Blind)", "409", "1,886", "244", "4,756", "+165 (+7.7%)"],
        ["E0 → E1b (DINO Guided)", "946 ★", "1,861", "269", "4,219", "+677 (+31.8%) ★"],
        ["E0 → E2b (SAM 2 Guided)", "853", "1,565", "565", "4,312", "+288 (+13.5%)"],
        ["E1b → E2b (Mask vs Box)", "305", "2,113", "694", "4,183", "-389 (nhưng cứu 305 ảnh)"],
        ["Oracle Ensemble (E1b ∪ E2b)", "3,112 đúng Top-1 (42.66% Hit@1, 67.11% Hit@5) - Tăng +13.46% so với E0", "", "", "", ""]
    ]

    fig, ax = plt.subplots(figsize=(10.5, 3.0), dpi=250)
    ax.axis('off')
    
    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9.5)
    table.scale(1, 1.45)
    
    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#DDDDDD')
        cell.set_linewidth(0.5)
        if row == 0:
            cell.set_text_props(weight='bold', color='white')
            cell.set_facecolor('#1F2937')
        elif row == len(rows):
            cell.set_text_props(weight='bold', color='#7C2D12')
            cell.set_facecolor('#FEF3C7')
        else:
            if col == 0:
                cell.set_text_props(ha='left', weight='bold')
            if "★" in cell.get_text().get_text():
                cell.set_text_props(weight='bold', color='#166534')
                cell.set_facecolor('#DCFCE7')
            elif row % 2 == 1:
                cell.set_facecolor('#FAFAFA')

    plt.title("Table 3: Query Transition Dynamics & Oracle Ensemble Potential", fontsize=13, weight='bold', pad=15)
    plt.tight_layout()
    plt.savefig('/Users/nguyencolece/Desktop/retail system/evaluation/reports/latex/images/table_3_transition_dynamics.png', bbox_inches='tight')
    plt.close()

if __name__ == "__main__":
    render_table_1()
    render_table_2()
    render_table_3()
    print("Rendered 3 table images successfully!")

