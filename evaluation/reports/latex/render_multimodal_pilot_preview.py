import os
import matplotlib.pyplot as plt

os.makedirs('evaluation/reports/latex/images', exist_ok=True)

def render_table_multimodal():
    headers = [
        "Cấu Hình Pipeline (Multimodal Fusion)",
        "Hit@1",
        "Hit@5",
        "Hit@10",
        "MRR@10",
        "MSR@5 (Đổi thuộc tính)",
        "PSR@5 (Giữ phom/dáng)"
    ]
    rows = [
        ["E1: Weighted Score Fusion", "0.0%", "7.5%", "15.0%", "0.0401", "77.5%", "55.0%"],
        ["E2: RRF Rank Fusion", "0.0%", "2.5%", "10.0%", "0.0155", "80.5% ★", "47.5%"],
        ["E3: Vector Blend (α=0.5)", "5.0%", "7.5%", "12.5%", "0.0692", "60.0%", "67.0%"],
        ["E4: Vector Blend (α=0.7)", "5.0%", "12.5% ★", "17.5% ★", "0.0815 ★", "52.0%", "67.5% ★"],
        ["E5: Vector Blend (Dynamic α - LLM)", "5.0%", "12.5% ★", "17.5% ★", "0.0815 ★", "52.0% – 60.0%", "67.5% ★"]
    ]

    fig, ax = plt.subplots(figsize=(11.5, 3.2), dpi=250)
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
        elif row in (1, 2):
            cell.set_facecolor('#F8FAFC') # Late fusion
        elif row in (3, 4):
            cell.set_facecolor('#FFFFFF')
        elif row == 5:
            cell.set_facecolor('#F0FDF4') # E5 Proposed
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#166534')

    plt.title("BẢNG SO SÁNH 5 CHIẾN LƯỢC MULTIMODAL RETRIEVAL (PILOT BENCHMARK)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_multimodal_pilot.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")

if __name__ == '__main__':
    render_table_multimodal()
