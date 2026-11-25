import os
import matplotlib.pyplot as plt

os.makedirs('evaluation/reports/latex/images', exist_ok=True)

def render_table_gate():
    headers = [
        "Chỉ Số Đánh Giá",
        "Mô Hình Đề Xuất ($E_1$)",
        "Baseline ($E_0$)",
        "Ý Nghĩa Kỹ Thuật Trong Hệ Thống Đối Thoại"
    ]
    rows = [
        ["Gate Accuracy (Tổng thể)", "75.56% ★", "66.67%", "Tỷ lệ phân luồng chính xác trên 90 queries"],
        ["Gate Precision (Chống Over-asking)", "58.00%", "N/A", "Tránh hỏi lại phiền hà khi query đã rõ"],
        ["Gate Recall (Chống Blind Search)", "96.67% ★", "0.0%", "Bắt trọn 29/30 ca mơ hồ, chặn rác tìm kiếm"],
        ["Gate F1-Score", "72.50% ★", "0.0%", "Cân bằng điều hòa giữa Precision và Recall"],
        ["True Positives (TP - Chặn đúng)", "29 / 30", "0 / 30", "D1 mơ hồ được chặn và trích xuất slot thiếu"],
        ["True Negatives (TN - Cho qua đúng)", "39 / 60", "60 / 60", "D2 & D3 được chuyển thẳng sang truy xuất"],
        ["False Positives (FP - Hỏi oan)", "21 / 60", "0 / 60", "Query rõ ràng nhưng bị chặn hỏi (Over-asking)"],
        ["False Negatives (FN - Lọt lưới)", "1 / 30", "30 / 30", "Query mơ hồ bị bỏ lọt tìm bừa (Under-asking)"],
        ["D1 Slot Extraction Accuracy", "100.0% ★", "0.0%", "30/30 câu D1 xác định đúng slot cốt lõi thiếu"],
        ["D2 Step-Back Preservation", "100.0% ★", "N/A", "10/10 câu Step-back bảo toàn giới tính & loại đồ"],
        ["P50 Latency (Thời gian xử lý)", "994.2 ms", "39.7 ms", "Local Qwen-1.7B + FashionSigLIP MaxSim"]
    ]

    fig, ax = plt.subplots(figsize=(11.5, 4.6), dpi=250)
    ax.axis('off')

    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(8.8)
    table.scale(1, 1.45)

    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#B0BEC5')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#1E293B')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif row in [1, 3, 4, 9, 10]:
            cell.set_facecolor('#F0FDF4')
            if col == 1:
                cell.get_text().set_fontweight('bold')
                cell.get_text().set_color('#166534')
        elif row in [7, 8]:
            cell.set_facecolor('#FFFBEB')
        else:
            cell.set_facecolor('#FFFFFF')

    plt.title("BẢNG 1: HIỆU NĂNG CLARIFICATION GATE & MA TRẬN NHẦM LẪN (GROUP D)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_d_gate.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def render_table_breakdown():
    headers = [
        "Kịch Bản (Scenario)",
        "Quy Mô (Q)",
        "Quyết Định Đúng",
        "Độ Chính Xác (%)",
        "Hành Động Của Hệ Thống ($E_1$)"
    ]
    rows = [
        ["D1: Underspecified (Mơ hồ)", "30", "29", "96.7% ★", "Kích hoạt Gate, dừng tìm kiếm, sinh câu hỏi làm rõ"],
        ["D2: Subjective (Cảm tính)", "30", "10", "33.3%", "Cho qua Gate, kích hoạt Step-back query + RRF fusion"],
        ["D3: Well-Specified Control", "30", "29", "96.7% ★", "Cho qua Gate, Direct search không trễ nải (Zero friction)"],
        ["[ TỔNG HỢP TOÀN BỘ ]", "90", "68", "75.6% ★", "Phân luồng tự động thông minh theo trạng thái thông tin"]
    ]

    fig, ax = plt.subplots(figsize=(10.5, 2.5), dpi=250)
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
        elif row in [1, 3]:
            cell.set_facecolor('#F0FDF4')
            if col == 3:
                cell.get_text().set_fontweight('bold')
                cell.get_text().set_color('#166534')
        elif row == 4:
            cell.set_facecolor('#EFF6FF')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1E40AF')
        else:
            cell.set_facecolor('#FFFFFF')

    plt.title("BẢNG 2: PHÂN RÃ HIỆU NĂNG THEO TỪNG KỊCH BẢN THỬ NGHIỆM (GROUP D)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_d_breakdown.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


if __name__ == '__main__':
    render_table_gate()
    render_table_breakdown()

