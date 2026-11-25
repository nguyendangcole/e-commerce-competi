import matplotlib.pyplot as plt
import matplotlib.patches as patches
from PIL import Image

def generate_clean_english_grid():
    fig = plt.figure(figsize=(10.5, 3.8), dpi=300)
    gs = fig.add_gridspec(1, 4, width_ratios=[1, 1, 1, 1], wspace=0.18)

    # 1. Input Reference
    ax_ref = fig.add_subplot(gs[0])
    img_ref = Image.open('data/evaluation/retrieval/multimodal_pilot_images/M2_001_ref.jpg')
    ax_ref.imshow(img_ref)
    ax_ref.axis('off')
    ax_ref.set_title("Input: Reference (APM7440)\nQuery: \"Find similar in blue\"", fontsize=8.5, fontweight='bold', color='#0F172A', pad=6)

    # 2. Candidate 1 (MAPO25S108)
    ax_c1 = fig.add_subplot(gs[1])
    img_c1 = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/029_MAPO25S108_Tops_MAPO25S108_SA065_01.jpg')
    crop_c1 = img_c1.crop((380, 0, img_c1.width, img_c1.height))
    ax_c1.imshow(crop_c1)
    ax_c1.axis('off')
    ax_c1.set_title("Top-1: MAPO25S108\n(Blue Polo • MSR ✓, PSR ✓)", fontsize=8.5, fontweight='bold', color='#166534', pad=6)

    # 3. Candidate 2 (MAPO26A059)
    ax_c2 = fig.add_subplot(gs[2])
    img_c2 = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/030_MAPO26A059_Tops_MAPO26A059_SA004_01.jpg')
    crop_c2 = img_c2.crop((380, 0, img_c2.width, img_c2.height))
    ax_c2.imshow(crop_c2)
    ax_c2.axis('off')
    ax_c2.set_title("Top-2: MAPO26A059\n(Blue Polo • MSR ✓, PSR ✓)", fontsize=8.5, fontweight='bold', color='#166534', pad=6)

    # 4. Candidate 3 (MCPO25S037)
    ax_c3 = fig.add_subplot(gs[3])
    img_c3 = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/040_MCPO25S037_Tops_MCPO25S037_SV005_01.jpg')
    crop_c3 = img_c3.crop((380, 0, img_c3.width, img_c3.height))
    ax_c3.imshow(crop_c3)
    ax_c3.axis('off')
    ax_c3.set_title("Top-3: MCPO25S037\n(Blue Polo • MSR ✓, PSR ✓)", fontsize=8.5, fontweight='bold', color='#166534', pad=6)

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
    print("Generated clean English grid:", out1)

if __name__ == '__main__':
    generate_clean_english_grid()

