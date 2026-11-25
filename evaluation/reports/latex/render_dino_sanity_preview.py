#!/usr/bin/env python3
"""Renders publication-style preview of Table 4: Grounding DINO Sanity Check."""
import matplotlib.pyplot as plt
import os

os.makedirs('evaluation/reports/latex/images', exist_ok=True)

def render_table():
    headers = [
        "Target Garment Type", 
        "Evaluated\nSamples", 
        "E1a (Generic DINO)\nCrop Accuracy", 
        "E1b (Guided DINO)\nCrop Accuracy", 
        "Δ (E1b - E1a)\nAccuracy Gain", 
        "Ensemble Union\n(E1a ∪ E1b)"
    ]
    rows = [
        ["Jacket (Bomber / Windbreaker)", "25", "52.0% (13/25)", "100.0% (25/25)", "+48.0%", "100.0% (25/25)"],
        ["Sun Protection Jacket", "25", "96.0% (24/25)", "48.0% (12/25)", "-48.0%", "96.0% (24/25)"],
        ["Overall Tops Benchmark", "50", "74.0% (37/50)", "74.0% (37/50)", "0.0%", "98.0% (49/50)"],
    ]

    fig, ax = plt.subplots(figsize=(9.5, 3.2), dpi=300)
    ax.axis('off')
    tbl = ax.table(cellText=rows, colLabels=headers, loc='center', cellLoc='center')
    tbl.auto_set_font_size(False)
    tbl.set_fontsize(9.5)
    tbl.scale(1, 1.6)

    # Style classic booktabs
    for (row, col), cell in tbl.get_celld().items():
        cell.set_facecolor('white')
        cell.set_edgecolor('none')
        if row == 0:
            cell.set_text_props(weight='bold')
            cell.set_edgecolor('black')
            cell.set_linewidth(1.2)
        else:
            r_idx = row - 1
            if r_idx == 2:  # Overall row
                cell.set_text_props(weight='bold')
                cell.set_edgecolor('black')
                cell.set_linewidth(0.8)
            if col == 0:
                cell.set_text_props(ha='left')
            val = cell.get_text().get_text()
            if val in ["100.0% (25/25)", "96.0% (24/25)", "+48.0%", "98.0% (49/50)"]:
                cell.set_text_props(weight='bold')

    plt.title("Table 4: Human Evaluation of Grounding DINO Bounding Box Crop Accuracy (N=50)", fontsize=11, weight='bold', pad=14)
    plt.tight_layout()
    output_path = 'evaluation/reports/latex/images/table_4_dino_sanity_check.png'
    plt.savefig(output_path, bbox_inches='tight')
    plt.close()
    print(f"Rendered: {output_path}")

if __name__ == "__main__":
    render_table()

