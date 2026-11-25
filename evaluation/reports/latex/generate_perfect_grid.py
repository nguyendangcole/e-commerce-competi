import matplotlib.pyplot as plt
from PIL import Image

def generate_perfect_blue_polo_grid():
    fig = plt.figure(figsize=(10.5, 3.8), dpi=300)
    gs = fig.add_gridspec(1, 4, width_ratios=[1, 1, 1, 1], wspace=0.18)

    # 1. Input Reference
    ax_ref = fig.add_subplot(gs[0])
    img_ref = Image.open('data/evaluation/retrieval/multimodal_pilot_images/M2_001_ref.jpg')
    ax_ref.imshow(img_ref)
    ax_ref.axis('off')
    ax_ref.set_title("Input: Reference (APM7440)\nQuery: \"Find similar in blue\"", fontsize=8.5, fontweight='bold', color='#0F172A', pad=6)

    # 2. Candidate 1 (APM7003 - Navy Blue Polo)
    ax_c1 = fig.add_subplot(gs[1])
    img_c1 = Image.open('/Users/nguyencolece/Downloads/ảnh tải/ảnh studio/APM7003/APM7003_NAV_01.jpg')
    ax_c1.imshow(img_c1)
    ax_c1.axis('off')
    ax_c1.set_title("Top-1: APM7003\n(Navy Polo • MSR ✓, PSR ✓)", fontsize=8.5, fontweight='bold', color='#166534', pad=6)

    # 3. Candidate 2 (APM3635 - Dark Navy Polo)
    ax_c2 = fig.add_subplot(gs[2])
    img_c2 = Image.open('/Users/nguyencolece/Downloads/ảnh tải/ảnh studio/APM3635/APM3635_NAV_07.jpg')
    ax_c2.imshow(img_c2)
    ax_c2.axis('off')
    ax_c2.set_title("Top-2: APM3635\n(Navy Polo • MSR ✓, PSR ✓)", fontsize=8.5, fontweight='bold', color='#166534', pad=6)

    # 4. Candidate 3 (APM7434 - Sky Blue Polo)
    ax_c3 = fig.add_subplot(gs[3])
    img_c3 = Image.open('/Users/nguyencolece/Downloads/ảnh tải/ảnh studio/APM7434/APM7434_XLM_09.jpg')
    ax_c3.imshow(img_c3)
    ax_c3.axis('off')
    ax_c3.set_title("Top-3: APM7434\n(Sky Blue Polo • MSR ✓, PSR ✓)", fontsize=8.5, fontweight='bold', color='#166534', pad=6)

    # Clean minimal note at bottom
    fig.text(0.5, 0.02, 
             "Ground-truth single target in benchmark: APM7441 (penalized as Hit@5=0% despite perfect 100% commercial relevance).",
             ha='center', fontsize=8, fontstyle='italic', color='#64748B')

    plt.tight_layout(rect=[0, 0.05, 1, 0.98])
    
    out1 = 'evaluation/reports/latex/multimodal_pilot_bundle/images/figure_hit_rate_explanation.png'
    out2 = 'evaluation/reports/latex/images/figure_hit_rate_explanation.png'
    plt.savefig(out1, bbox_inches='tight')
    plt.savefig(out2, bbox_inches='tight')
    plt.close()
    print("Generated perfect blue polo grid:", out1)

if __name__ == '__main__':
    generate_perfect_blue_polo_grid()

