#!/usr/bin/env python3
import json
import os
from pathlib import Path
import matplotlib.pyplot as plt

os.makedirs('evaluation/reports/latex/images', exist_ok=True)
SUMMARY_JSON = Path('evaluation/reports/yody_text_group_b_summary.json')


def render_table_overall(summary: dict):
    e0 = summary["e0_baseline"]["overall"]
    e1 = summary["e1_multi_query_rrf"]["overall"]

    headers = [
        "Pipeline Configuration",
        "nDCG@10",
        "nDCG@5",
        "Hit@1",
        "Hit@5",
        "Hit@10",
        "MRR@10",
        "Prec@10",
        "Latency P50",
    ]
    rows = [
        [
            "E0: Baseline (Dense SigLIP)",
            f"{e0['ndcg@10']:.1f}%",
            f"{e0['ndcg@5']:.1f}%",
            f"{e0['hit@1']:.1f}%",
            f"{e0['hit@5']:.1f}%",
            f"{e0['hit@10']:.1f}%",
            f"{e0['mrr@10']:.1f}%",
            f"{e0['precision@10']:.1f}%",
            f"{e0['latency_p50_ms']} ms",
        ],
        [
            "E1: Multi-Query RRF (Proposed)",
            f"{e1['ndcg@10']:.1f}% ★",
            f"{e1['ndcg@5']:.1f}% ★",
            f"{e1['hit@1']:.1f}% ★",
            f"{e1['hit@5']:.1f}% ★",
            f"{e1['hit@10']:.1f}% ★",
            f"{e1['mrr@10']:.1f}% ★",
            f"{e1['precision@10']:.1f}% ★",
            f"{e1['latency_p50_ms']} ms",
        ],
        [
            "[ CHÊNH LỆCH DELTA ]",
            f"+{e1['ndcg@10'] - e0['ndcg@10']:.1f}%",
            f"+{e1['ndcg@5'] - e0['ndcg@5']:.1f}%",
            f"+{e1['hit@1'] - e0['hit@1']:.1f}%",
            f"+{e1['hit@5'] - e0['hit@5']:.1f}%",
            f"+{e1['hit@10'] - e0['hit@10']:.1f}%",
            f"+{e1['mrr@10'] - e0['mrr@10']:.1f}%",
            f"+{e1['precision@10'] - e0['precision@10']:.1f}%",
            f"+{e1['latency_p50_ms'] - e0['latency_p50_ms']:.1f} ms",
        ],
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

    plt.title("BẢNG SO SÁNH TỔNG THỂ: E0 (BASELINE) VS E1 (MULTI-QUERY RRF) — GROUP B", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_b_overall.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def render_table_breakdown(summary: dict):
    e0_sc = summary["e0_baseline"]["scenarios"]
    e1_sc = summary["e1_multi_query_rrf"]["scenarios"]

    headers = [
        "Scenario ID",
        "Tên Kịch Bản",
        "Số câu",
        "E0 nDCG@10",
        "E1 nDCG@10",
        "E0 Hit@10",
        "E1 Hit@10",
        "Chênh Lệch nDCG",
    ]
    scenario_names = {
        "B1_occasion": "Occasion-Based (Office, Sport, Winter, Home)",
        "B2_style": "Style & Aesthetic (Minimalism, Smart-Casual, Feminine)",
        "B3_sensory": "Sensory & Fabric (Wrinkle, Breathable, Soft, Stretch)",
    }

    rows = []
    for sc in sorted(e0_sc.keys()):
        m0 = e0_sc[sc]
        m1 = e1_sc[sc]
        delta = m1['ndcg@10'] - m0['ndcg@10']
        rows.append([
            sc[:2].upper(),
            scenario_names.get(sc, sc),
            str(m0['count']),
            f"{m0['ndcg@10']:.1f}%",
            f"{m1['ndcg@10']:.1f}% ★",
            f"{m0['hit@10']:.1f}%",
            f"{m1['hit@10']:.1f}% ★",
            f"+{delta:.1f}%",
        ])

    e0 = summary["e0_baseline"]["overall"]
    e1 = summary["e1_multi_query_rrf"]["overall"]
    rows.append([
        "[ TỔNG ]",
        "Group B (180 Queries)",
        "180",
        f"{e0['ndcg@10']:.1f}%",
        f"{e1['ndcg@10']:.1f}% ★",
        f"{e0['hit@10']:.1f}%",
        f"{e1['hit@10']:.1f}% ★",
        f"+{e1['ndcg@10'] - e0['ndcg@10']:.1f}%",
    ])

    fig, ax = plt.subplots(figsize=(13.0, 3.5), dpi=250)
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
        cell.set_edgecolor('#B0BEC5')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#0F172A')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif row == len(rows):
            cell.set_facecolor('#EFF6FF')
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#1E40AF')
        else:
            if col == 4 or col == 6:
                cell.get_text().set_color('#166534')
                cell.get_text().set_fontweight('bold')
            if col == 7:
                cell.get_text().set_color('#1E40AF')
                cell.get_text().set_fontweight('bold')

    plt.title("PHÂN TÍCH CHI TIẾT TỪNG KỊCH BẢN GROUP B: B1 (OCCASION) VS B2 (STYLE) VS B3 (SENSORY)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_b_breakdown.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def render_table_human_validation():
    human_json_path = Path('evaluation/reports/yody_text_group_b_human_validated_summary.json')
    if not human_json_path.exists():
        print(f"Human summary JSON not found: {human_json_path}")
        return
    with open(human_json_path, mode='r', encoding='utf-8') as f:
        data = json.load(f)

    h0 = data['human_ground_truth']['e0_baseline']['overall']
    h1 = data['human_ground_truth']['e1_multi_query_rrf']['overall']

    headers = [
        "Evaluation Condition",
        "nDCG@10",
        "nDCG@5",
        "Hit@1",
        "Hit@5",
        "Hit@10",
        "MRR@10",
        "Prec@10",
    ]
    rows = [
        [
            "E0: Baseline Dense (Human Gold)",
            f"{h0['ndcg@10']:.1f}%",
            f"{h0['ndcg@5']:.1f}%",
            f"{h0['hit@1']:.1f}%",
            f"{h0['hit@5']:.1f}%",
            f"{h0['hit@10']:.1f}%",
            f"{h0['mrr@10']:.1f}%",
            f"{h0['precision@10']:.1f}%",
        ],
        [
            "E1: Multi-Query RRF (Human Gold)",
            f"{h1['ndcg@10']:.1f}% ★",
            f"{h1['ndcg@5']:.1f}% ★",
            f"{h1['hit@1']:.1f}% ★",
            f"{h1['hit@5']:.1f}% ★",
            f"{h1['hit@10']:.1f}% ★",
            f"{h1['mrr@10']:.1f}% ★",
            f"{h1['precision@10']:.1f}% ★",
        ],
        [
            "[ CHÊNH LỆCH DELTA GOLD ]",
            f"+{h1['ndcg@10'] - h0['ndcg@10']:.1f}%",
            f"+{h1['ndcg@5'] - h0['ndcg@5']:.1f}%",
            f"+{h1['hit@1'] - h0['hit@1']:.1f}%",
            f"+{h1['hit@5'] - h0['hit@5']:.1f}%",
            f"+{h1['hit@10'] - h0['hit@10']:.1f}%",
            f"+{h1['mrr@10'] - h0['mrr@10']:.1f}%",
            f"+{h1['precision@10'] - h0['precision@10']:.1f}%",
        ],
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

    plt.title("ĐÁNH GIÁ CHUẨN VÀNG CON NGƯỜI (HUMAN GROUND TRUTH, N = 45 QUERIES, 558 ỨNG VIÊN)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_text_group_b_human_validation.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")


def main():
    if not SUMMARY_JSON.exists():
        print(f"Summary JSON not found: {SUMMARY_JSON}")
        return
    with open(SUMMARY_JSON, mode='r', encoding='utf-8') as f:
        summary = json.load(f)
    render_table_overall(summary)
    render_table_breakdown(summary)
    render_table_human_validation()


if __name__ == '__main__':
    main()

