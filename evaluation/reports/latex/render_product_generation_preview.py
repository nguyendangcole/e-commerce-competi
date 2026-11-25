#!/usr/bin/env python3
"""Render professional publication-grade tables and charts for Product Generation Benchmark."""

import json
import os
from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np

os.makedirs('evaluation/reports/latex/images', exist_ok=True)
SUMMARY_JSON = Path('evaluation/reports/yody_product_generation_summary.json')


def load_data():
    with open(SUMMARY_JSON, 'r', encoding='utf-8') as f:
        return json.load(f)


def render_overall_table(data):
    m_05b = data["models"]["qwen2.5:0.5b"]["overall"]
    m_1b = data["models"]["llama3.2:1B"]["overall"]
    m_17b = data["models"]["qwen3:1.7b"]["overall"]

    headers = [
        "Chỉ Số Đánh Giá",
        "Qwen2.5-0.5B",
        "Llama3.2-1B (Meta)",
        "Qwen3-1.7B (Đề Xuất)",
        "Mục Tiêu Tối Ưu",
    ]

    rows = [
        [
            "Độ trung thực (Faithfulness 1-5)",
            f"{m_05b['mean_faithfulness']:.2f} / 5.0",
            f"{m_1b['mean_faithfulness']:.2f} / 5.0",
            f"{m_17b['mean_faithfulness']:.2f} / 5.0",
            "5.0 (Càng cao càng tốt)",
        ],
        [
            "Tỷ lệ có ảo giác (Hallucination)",
            f"{m_05b['hallucination_rate']:.1f}%",
            f"{m_1b['hallucination_rate']:.1f}%",
            f"{m_17b['hallucination_rate']:.1f}%",
            "0.0% (Càng thấp càng tốt)",
        ],
        [
            "Tỷ lệ sai giá (Price Error)",
            f"{m_05b['price_error_rate']:.1f}%",
            f"{m_1b['price_error_rate']:.1f}%",
            f"{m_17b['price_error_rate']:.1f}%",
            "0.0% (Càng thấp càng tốt)",
        ],
        [
            "Độ chính xác từ chối (Refusal)",
            f"{m_05b['refusal_accuracy']:.1f}%",
            f"{m_1b['refusal_accuracy']:.1f}%",
            f"{m_17b['refusal_accuracy']:.1f}%",
            "100.0% (Càng cao càng tốt)",
        ],
        [
            "Độ trễ trung vị (Latency P50)",
            f"{m_05b['latency_p50_sec']:.2f} s",
            f"{m_1b['latency_p50_sec']:.2f} s",
            f"{m_17b['latency_p50_sec']:.2f} s",
            "< 2.0 s (Càng nhanh càng tốt)",
        ],
        [
            "Độ trễ phân vị 95 (Latency P95)",
            f"{m_05b['latency_p95_sec']:.2f} s",
            f"{m_1b['latency_p95_sec']:.2f} s",
            f"{m_17b['latency_p95_sec']:.2f} s",
            "< 5.0 s (Càng nhanh càng tốt)",
        ],
        [
            "Bộ nhớ chiếm dụng (RAM/VRAM)",
            "~0.4 GB",
            "~1.3 GB",
            "~2.0 GB",
            "Càng nhẹ càng tiết kiệm",
        ],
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
            cell.set_facecolor('#0F172A')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif col == 0:
            cell.set_facecolor('#F8FAFC')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1E293B')
            cell.set_text_props(ha='left')
        elif col == 2:  # Llama 3.2: 1B
            cell.set_facecolor('#EFF6FF')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1D4ED8')
        elif col == 3:  # Qwen3: 1.7b
            cell.set_facecolor('#F0FDF4')
        else:
            cell.set_facecolor('#FFFFFF')

    plt.title("BẢNG TỔNG HỢP SO SÁNH NĂNG LỰC SINH VÀ ẢO GIÁC (AUDITED BY QWEN2.5-3B JUDGE)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_product_generation_overall.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def render_modality_table(data):
    mods = ["text_only", "image_only", "multimodal_cir", "zero_match"]
    mod_names = {
        "text_only": "1. Text-Only (A, B, C, D) [N=24]",
        "image_only": "2. Image-Only Studio [N=12]",
        "multimodal_cir": "3. Multimodal CIR [N=16]",
        "zero_match": "4. Zero-Match & OOD [N=8]",
    }

    headers = [
        "Phương Thức Truy Xuất",
        "Qwen 0.5B Score",
        "Qwen 0.5B Ảo Giác",
        "Llama 1B Score",
        "Llama 1B Ảo Giác",
        "Qwen 1.7B Score",
        "Qwen 1.7B Ảo Giác",
    ]

    rows = []
    for mod in mods:
        m05 = data["models"]["qwen2.5:0.5b"]["modalities"][mod]
        m1 = data["models"]["llama3.2:1B"]["modalities"][mod]
        m17 = data["models"]["qwen3:1.7b"]["modalities"][mod]

        rows.append([
            mod_names[mod],
            f"{m05['mean_faithfulness']:.2f}",
            f"{m05['hallucination_rate']:.1f}%",
            f"{m1['mean_faithfulness']:.2f}",
            f"{m1['hallucination_rate']:.1f}%",
            f"{m17['mean_faithfulness']:.2f}",
            f"{m17['hallucination_rate']:.1f}%",
        ])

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
    table.scale(1, 1.45)

    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#B0BEC5')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#0F172A')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif col == 0:
            cell.set_facecolor('#F8FAFC')
            cell.get_text().set_fontweight('bold')
            cell.set_text_props(ha='left')
        elif col in (3, 4):
            cell.set_facecolor('#EFF6FF')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1E40AF')
        else:
            cell.set_facecolor('#FFFFFF')

    plt.title("PHÂN TÍCH ĐỘ TRUNG THỰC VÀ TỶ LỆ ẢO GIÁC THEO TỪNG PHƯƠNG THỨC TÌM KIẾM", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_product_generation_modalities.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def render_comparison_chart(data):
    models = ["Qwen2.5-0.5B", "Llama3.2-1B", "Qwen3-1.7B"]
    keys = ["qwen2.5:0.5b", "llama3.2:1B", "qwen3:1.7b"]

    faithfulness = [data["models"][k]["overall"]["mean_faithfulness"] for k in keys]
    hallucination = [data["models"][k]["overall"]["hallucination_rate"] for k in keys]
    latencies = [data["models"][k]["overall"]["latency_p50_sec"] for k in keys]

    x = np.arange(len(models))
    width = 0.35

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4.5), dpi=250)

    # Subplot 1: Faithfulness & Hallucination Rate
    rects1 = ax1.bar(x - width/2, faithfulness, width, label='Độ trung thực (1-5)', color='#2563EB')
    ax1_twin = ax1.twinx()
    rects2 = ax1_twin.bar(x + width/2, hallucination, width, label='Tỷ lệ ảo giác (%)', color='#DC2626', alpha=0.85)

    ax1.set_ylabel('Điểm Trung Thực (1-5)', color='#2563EB', fontweight='bold')
    ax1_twin.set_ylabel('Tỷ Lệ Ảo Giác (%)', color='#DC2626', fontweight='bold')
    ax1.set_xticks(x)
    ax1.set_xticklabels(models, fontweight='bold')
    ax1.set_ylim(0, 5.0)
    ax1_twin.set_ylim(0, 100)
    ax1.set_title('Độ Trung Thực vs Tỷ Lệ Ảo Giác', fontweight='bold', fontsize=10)
    ax1.grid(axis='y', linestyle='--', alpha=0.3)

    for r in rects1:
        h = r.get_height()
        ax1.annotate(f'{h:.2f}', xy=(r.get_x() + r.get_width()/2, h),
                     xytext=(0, 3), textcoords="offset points", ha='center', va='bottom', fontsize=8, fontweight='bold')
    for r in rects2:
        h = r.get_height()
        ax1_twin.annotate(f'{h:.1f}%', xy=(r.get_x() + r.get_width()/2, h),
                          xytext=(0, 3), textcoords="offset points", ha='center', va='bottom', fontsize=8, fontweight='bold', color='#DC2626')

    # Subplot 2: Latency P50 vs P95
    p95 = [data["models"][k]["overall"]["latency_p95_sec"] for k in keys]
    rects3 = ax2.bar(x - width/2, latencies, width, label='Latency P50 (s)', color='#059669')
    rects4 = ax2.bar(x + width/2, p95, width, label='Latency P95 (s)', color='#10B981', alpha=0.7)

    ax2.set_ylabel('Thời Gian Phản Hồi (Giây)', fontweight='bold')
    ax2.set_xticks(x)
    ax2.set_xticklabels(models, fontweight='bold')
    ax2.set_title('Độ Trễ Sinh Câu Trả Lời (Latency P50 & P95)', fontweight='bold', fontsize=10)
    ax2.grid(axis='y', linestyle='--', alpha=0.3)
    ax2.legend(loc='upper left', fontsize=8)

    for r in rects3:
        h = r.get_height()
        ax2.annotate(f'{h:.2f}s', xy=(r.get_x() + r.get_width()/2, h),
                     xytext=(0, 3), textcoords="offset points", ha='center', va='bottom', fontsize=8, fontweight='bold')
    for r in rects4:
        h = r.get_height()
        ax2.annotate(f'{h:.2f}s', xy=(r.get_x() + r.get_width()/2, h),
                     xytext=(0, 3), textcoords="offset points", ha='center', va='bottom', fontsize=8, fontweight='bold')

    plt.suptitle("SO SÁNH ĐA TIÊU CHÍ GIỮA CÁC MÔ HÌNH SINH (YODY GENERATION BENCHMARK)", fontsize=11, fontweight='bold', y=0.98)
    out_path = 'evaluation/reports/latex/images/chart_product_generation_tradeoff.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def main():
    data = load_data()
    render_overall_table(data)
    render_modality_table(data)
    render_comparison_chart(data)


if __name__ == '__main__':
    main()

