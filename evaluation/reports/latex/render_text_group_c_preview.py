import os
import matplotlib.pyplot as plt

os.makedirs('evaluation/reports/latex/images', exist_ok=True)

def render_table_overall():
    headers = [
        "Pipeline Configuration",
        "CSR@1",
        "CSR@5",
        "CSR@10",
        "Hit@1",
        "Hit@5",
        "Hit@10",
        "Recall@10",
        "No-Match Acc",
        "Latency P50",
    ]
    rows = [
        ["E0: Baseline (Dense Only)", "47.5%", "45.6%", "41.1%", "47.5%", "87.1%", "93.2%", "30.7%", "0.0%", "34.3 ms"],
        ["E1: Constraint-Aware (Hybrid)", "89.3% ★", "89.3% ★", "88.4% ★", "89.3% ★", "100.0% ★", "100.0% ★", "61.3% ★", "100.0% ★", "34.2 ms ★"],
        ["[ CHÊNH LỆCH DELTA ]", "+41.8%", "+43.7%", "+47.3%", "+41.8%", "+12.9%", "+6.8%", "+30.6%", "+100.0%", "-0.1 ms"],
    ]

    fig, ax = plt.subplots(figsize=(11.5, 2.8), dpi=250)
    ax.axis('off')

    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(9.0)
    table.scale(1, 1.5)

    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#B0BEC5')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#1E293B')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif row == 1:
            cell.set_facecolor('#FFF7ED')
        elif row == 2:
            cell.set_facecolor('#F0FDF4')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#166534')
        elif row == 3:
            cell.set_facecolor('#EFF6FF')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1E40AF')

    plt.title("BẢNG SO SÁNH TỔNG THỂ: E0 (BASELINE) VS E1 (CONSTRAINT-AWARE) - GROUP C", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_c_overall.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def render_table_breakdown():
    headers = [
        "Scenario ID",
        "Tên Kịch Bản",
        "Số câu",
        "E0 CSR@10",
        "E1 CSR@10",
        "E0 Hit@10",
        "E1 Hit@10",
        "Nguyên nhân thất bại của E0 Baseline",
    ]
    rows = [
        ["C1", "Price Ceiling (<300k)", "40", "42.8%", "100.0% ★", "100.0%", "100.0%", "Không hiểu số học, kéo về áo đắt tiền (>500k)"],
        ["C2", "Size In-Stock (Size XL)", "40", "45.8%", "81.6% ★", "95.0%", "100.0% ★", "Không nhìn thấy tồn kho size, kéo về mẫu hết size"],
        ["C3", "General Availability", "30", "55.7%", "100.0% ★", "100.0%", "100.0%", "Kéo về sản phẩm đã hết hàng trong catalog"],
        ["C4", "Color + Size In-Stock", "40", "38.8%", "64.7% ★", "92.5%", "100.0% ★", "Thất bại kép về tổ hợp màu sắc và size còn hàng"],
        ["C5", "Negative Pattern (no stripes)", "30", "57.0%", "100.0% ★", "100.0%", "100.0%", "Bẫy phủ định: từ 'stripes' làm model kéo áo kẻ ra"],
        ["C6", "Material Excl (no poly)", "25", "29.6%", "100.0% ★", "88.0%", "100.0% ★", "Không phân biệt được vải cotton pha sợi nilon"],
        ["C7", "Price Range (200k-400k)", "25", "34.4%", "100.0% ★", "88.0%", "100.0% ★", "Vi phạm cả biên giá sàn và giá trần"],
        ["C8", "Feature Tags (breathable)", "20", "28.0%", "100.0% ★", "85.0%", "100.0% ★", "Bỏ qua các tính năng vải kỹ thuật"],
        ["C9", "Multi-Constraint (5 attrs)", "30", "29.7%", "63.2% ★", "83.3%", "100.0% ★", "Xác suất ngẫu nhiên thỏa mãn 5 điều kiện cực thấp"],
        ["C10", "No-Match Edge Case", "20", "NMA: 0.0%", "NMA: 100% ★", "N/A", "N/A", "Ảo giác gợi ý: kho không có nhưng vẫn trả về 10 áo"],
        ["[ TỔNG ]", "Group C (10 Scenarios)", "300", "41.1%", "88.4% ★", "93.2%", "100.0% ★", "Tầng Filter loại bỏ triệt để sai phạm ràng buộc"],
    ]

    fig, ax = plt.subplots(figsize=(13.5, 5.5), dpi=250)
    ax.axis('off')

    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(8.5)
    table.scale(1, 1.45)

    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#CFD8DC')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#1E293B')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif row == len(rows):
            cell.set_facecolor('#DCFCE7')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#14532D')
        elif row % 2 == 1:
            cell.set_facecolor('#F8FAFC')

    plt.title("CHI TIẾT 10 KỊCH BẢN GROUP C: PHÂN TÍCH NGUYÊN NHÂN LỖI CỦA E0 BASELINE", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_c_breakdown.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")

if __name__ == "__main__":
    render_table_overall()
    render_table_breakdown()

