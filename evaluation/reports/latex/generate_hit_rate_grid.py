import matplotlib.pyplot as plt
import matplotlib.patches as patches
from PIL import Image

def generate_hit_rate_explanation_figure():
    fig = plt.figure(figsize=(12, 5.5), dpi=300)
    
    # Grid layout: Left = User Input (1 col), Right = Retrieved Candidates Grid (3 cols)
    gs = fig.add_gridspec(2, 4, width_ratios=[1.2, 1, 1, 1], height_ratios=[4, 1.2], wspace=0.25, hspace=0.3)

    # 1. Input Image
    ax_input = fig.add_subplot(gs[0, 0])
    img_input = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/005_APM7440_Tops_APM7440_DEN_01.jpg')
    ax_input.imshow(img_input)
    ax_input.axis('off')
    ax_input.set_title("ẢNH ĐẦU VÀO CỦA KHÁCH\n(APM7440: Áo Polo Đen)", fontsize=9.5, fontweight='bold', color='#1E293B', pad=6)

    # Text Query Box under input
    ax_query = fig.add_subplot(gs[1, 0])
    ax_query.axis('off')
    box_q = patches.FancyBboxPatch((0.02, 0.05), 0.96, 0.9, boxstyle='round,pad=0.03',
                                  facecolor='#EFF6FF', edgecolor='#3B82F6', linewidth=1.2)
    ax_query.add_patch(box_q)
    ax_query.text(0.5, 0.65, "Câu lệnh chỉnh sửa:", fontsize=8.5, fontweight='bold', color='#1E40AF', ha='center', va='center')
    ax_query.text(0.5, 0.28, "\"Find a similar men's polo\nshirt but in blue color.\"", fontsize=8, fontstyle='italic', color='#1E3A8A', ha='center', va='center')

    # Candidate 1: MAPO25S108
    ax_c1 = fig.add_subplot(gs[0, 1])
    img_c1 = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/029_MAPO25S108_Tops_MAPO25S108_SA065_01.jpg')
    ax_c1.imshow(img_c1)
    ax_c1.axis('off')
    ax_c1.set_title("Top-1: MAPO25S108\n(Polo Xanh Navy)", fontsize=9, fontweight='bold', color='#166534', pad=6)

    ax_eval1 = fig.add_subplot(gs[1, 1])
    ax_eval1.axis('off')
    box_e1 = patches.FancyBboxPatch((0.02, 0.05), 0.96, 0.9, boxstyle='round,pad=0.03',
                                   facecolor='#F0FDF4', edgecolor='#22C55E', linewidth=1.1)
    ax_eval1.add_patch(box_e1)
    ax_eval1.text(0.5, 0.65, "✓ Đúng phom Polo (PSR)", fontsize=8, fontweight='bold', color='#15803D', ha='center', va='center')
    ax_eval1.text(0.5, 0.28, "✓ Đúng màu xanh (MSR)", fontsize=8, fontweight='bold', color='#15803D', ha='center', va='center')

    # Candidate 2: MAPO26A059
    ax_c2 = fig.add_subplot(gs[0, 2])
    img_c2 = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/030_MAPO26A059_Tops_MAPO26A059_SA004_01.jpg')
    ax_c2.imshow(img_c2)
    ax_c2.axis('off')
    ax_c2.set_title("Top-2: MAPO26A059\n(Polo Xanh Biển)", fontsize=9, fontweight='bold', color='#166534', pad=6)

    ax_eval2 = fig.add_subplot(gs[1, 2])
    ax_eval2.axis('off')
    box_e2 = patches.FancyBboxPatch((0.02, 0.05), 0.96, 0.9, boxstyle='round,pad=0.03',
                                   facecolor='#F0FDF4', edgecolor='#22C55E', linewidth=1.1)
    ax_eval2.add_patch(box_e2)
    ax_eval2.text(0.5, 0.65, "✓ Đúng phom Polo (PSR)", fontsize=8, fontweight='bold', color='#15803D', ha='center', va='center')
    ax_eval2.text(0.5, 0.28, "✓ Đúng màu xanh (MSR)", fontsize=8, fontweight='bold', color='#15803D', ha='center', va='center')

    # Candidate 3: MCPO25S037
    ax_c3 = fig.add_subplot(gs[0, 3])
    img_c3 = Image.open('evaluation/reports/dino_sanity_check_100_skus_model/040_MCPO25S037_Tops_MCPO25S037_SV005_01.jpg')
    ax_c3.imshow(img_c3)
    ax_c3.axis('off')
    ax_c3.set_title("Top-3: MCPO25S037\n(Polo Xanh Dệt Cổ)", fontsize=9, fontweight='bold', color='#166534', pad=6)

    ax_eval3 = fig.add_subplot(gs[1, 3])
    ax_eval3.axis('off')
    box_e3 = patches.FancyBboxPatch((0.02, 0.05), 0.96, 0.9, boxstyle='round,pad=0.03',
                                   facecolor='#F0FDF4', edgecolor='#22C55E', linewidth=1.1)
    ax_eval3.add_patch(box_e3)
    ax_eval3.text(0.5, 0.65, "✓ Đúng phom Polo (PSR)", fontsize=8, fontweight='bold', color='#15803D', ha='center', va='center')
    ax_eval3.text(0.5, 0.28, "✓ Đúng màu xanh (MSR)", fontsize=8, fontweight='bold', color='#15803D', ha='center', va='center')

    plt.suptitle("GIẢI MÃ NGHỊCH LÝ HIT@K: SỰ KHÁC BIỆT GIỮA ĐÁNH GIÁ ĐƠN SKU VÀ TRẢI NGHIỆM THỰC TẾ\n"
                 "(Benchmark chỉ chấm đúng duy nhất mã APM7441 ➔ Bị phạt Hit@5 = 0% dù cả 3 sản phẩm tìm ra đều làm hài lòng 100% khách hàng)", 
                 fontsize=10.5, fontweight='bold', y=0.98, color='#0F172A')

    out1 = 'evaluation/reports/latex/multimodal_pilot_bundle/images/figure_hit_rate_explanation.png'
    out2 = 'evaluation/reports/latex/images/figure_hit_rate_explanation.png'
    plt.savefig(out1, bbox_inches='tight')
    plt.savefig(out2, bbox_inches='tight')
    plt.close()
    print("Generated:", out1)

if __name__ == '__main__':
    generate_hit_rate_explanation_figure()

