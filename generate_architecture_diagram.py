import matplotlib.pyplot as plt
import matplotlib.patches as patches

def generate_architecture_diagram():
    fig, ax = plt.subplots(figsize=(11, 6.5), dpi=300)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis('off')
    
    # Background Canvas
    ax.add_patch(patches.Rectangle((0, 0), 100, 100, facecolor='#f8fafc', edgecolor='none'))
    
    # Title Banner
    ax.text(50, 96, "KisanSathi AI: End-to-End System Architecture & Telemetry Pipeline", 
            ha='center', va='center', fontsize=13, fontweight='bold', color='#0f172a')
    
    # LAYER 1: CLIENT TIER (FARMER & BUYER INTERACTION)
    ax.add_patch(patches.FancyBboxPatch((4, 73), 92, 19, boxstyle="round,pad=1.2", 
                                        facecolor='#ecfdf5', edgecolor='#10b981', linewidth=1.5))
    ax.text(6, 89, "CLIENT TIER: PRESENTATION & GROUNDED INTERACTION", fontsize=9.5, fontweight='bold', color='#047857')
    
    # Sub-boxes in Layer 1
    c_boxes = [
        ("Farmer Passbook UI\n(Vite + React + Tailwind)", 7, 75, 26, 11),
        ("Indic Voice & TTS Engine\n(Bengali / Hindi / English)", 37, 75, 26, 11),
        ("B2B Direct Buyer Console\n(Reverse Auction Bidding)", 67, 75, 26, 11)
    ]
    for title, x, y, w, h in c_boxes:
        ax.add_patch(patches.FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.8", 
                                            facecolor='#ffffff', edgecolor='#059669', linewidth=1.2))
        ax.text(x + w/2, y + h/2, title, ha='center', va='center', fontsize=8.5, fontweight='bold', color='#065f46')
        
    # ARROW Layer 1 to Layer 2
    for x in [20, 50, 80]:
        ax.annotate('', xy=(x, 68), xytext=(x, 73),
                    arrowprops=dict(arrowstyle="->", color='#059669', lw=1.8))
        
    # LAYER 2: API & SERVICE LAYER (FASTAPI REST SERVICES)
    ax.add_patch(patches.FancyBboxPatch((4, 49), 92, 17, boxstyle="round,pad=1.2", 
                                        facecolor='#eff6ff', edgecolor='#3b82f6', linewidth=1.5))
    ax.text(6, 63.5, "APPLICATION LAYER: FASTAPI HIGH-CONCURRENCY BACKEND", fontsize=9.5, fontweight='bold', color='#1d4ed8')
    
    api_boxes = [
        ("REST Endpoints\n/api/analyze, /api/seed-info", 7, 51, 26, 9.5),
        ("Bid Ingestion & Store\n/api/auction/bid (In-Memory)", 37, 51, 26, 9.5),
        ("Evaluator Telemetry\nReal-time Model & Risk Logs", 67, 51, 26, 9.5)
    ]
    for title, x, y, w, h in api_boxes:
        ax.add_patch(patches.FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.8", 
                                            facecolor='#ffffff', edgecolor='#2563eb', linewidth=1.2))
        ax.text(x + w/2, y + h/2, title, ha='center', va='center', fontsize=8.5, fontweight='bold', color='#1e40af')

    # ARROW Layer 2 to Layer 3
    for x in [20, 50, 80]:
        ax.annotate('', xy=(x, 44), xytext=(x, 49),
                    arrowprops=dict(arrowstyle="->", color='#2563eb', lw=1.8))

    # LAYER 3: INTELLIGENCE ENGINE (ML & OPTIMIZATION)
    ax.add_patch(patches.FancyBboxPatch((4, 21), 92, 21, boxstyle="round,pad=1.2", 
                                        facecolor='#fefce8', edgecolor='#eab308', linewidth=1.5))
    ax.text(6, 39.5, "ANALYTICS & AI CORE: HYBRID FORECASTING & NET OPTIMIZATION", fontsize=9.5, fontweight='bold', color='#a16207')
    
    engine_boxes = [
        ("Hybrid Price Forecaster\n• PyTorch LSTM (Seq=7)\n• HistGradientBoosting\n• 5-Day APMC Outlook", 7, 23, 27, 13.5),
        ("Net Realization Optimizer\n• Haversine Geodesic Dist\n• APMC Commission (2.5-5%)\n• Non-linear Spoilage Decay\n• Risk Penalty: λ·σ", 36.5, 23, 27, 13.5),
        ("Reverse Auction & Advisory\n• Farm-Gate Direct Matching\n• Price Trap Detection\n• Grounded RAG Narrative\n• Multilingual Prompts", 66, 23, 27, 13.5)
    ]
    for title, x, y, w, h in engine_boxes:
        ax.add_patch(patches.FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.8", 
                                            facecolor='#ffffff', edgecolor='#ca8a04', linewidth=1.2))
        ax.text(x + w/2, y + h/2, title, ha='center', va='center', fontsize=8.0, fontweight='bold', color='#854d0e')

    # ARROW Layer 3 to Layer 4
    for x in [20, 50, 80]:
        ax.annotate('', xy=(x, 16), xytext=(x, 21),
                    arrowprops=dict(arrowstyle="->", color='#ca8a04', lw=1.8))

    # LAYER 4: DATASET & GEOGRAPHIC REGISTRY
    ax.add_patch(patches.FancyBboxPatch((4, 3), 92, 11.5, boxstyle="round,pad=1.2", 
                                        facecolor='#f8fafc', edgecolor='#64748b', linewidth=1.5))
    ax.text(6, 12.5, "DATA & KNOWLEDGE BASE: REGIONAL AGMARKNET REPOSITORIES", fontsize=9.5, fontweight='bold', color='#334155')
    
    data_boxes = [
        ("mandi_history.csv\n(Potato: 1,526 Records)", 7, 4.5, 26, 6.5),
        ("tomato_history.csv\n(Tomato: 886 Records)", 37, 4.5, 26, 6.5),
        ("WB Mandi Geodesic Registry\n(Koley, Burdwan, Singur, Dankuni)", 67, 4.5, 26, 6.5)
    ]
    for title, x, y, w, h in data_boxes:
        ax.add_patch(patches.FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.6", 
                                            facecolor='#ffffff', edgecolor='#94a3b8', linewidth=1.0))
        ax.text(x + w/2, y + h/2, title, ha='center', va='center', fontsize=7.8, fontweight='bold', color='#475569')

    plt.tight_layout()
    plt.savefig("report_assets/fig_architecture.png")
    plt.close()
    print("Generated report_assets/fig_architecture.png")

if __name__ == "__main__":
    generate_architecture_diagram()
