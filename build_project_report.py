#!/usr/bin/env python3
import glob
import json
import os
import sys

# Auto-resolve virtual environment dependencies if invoked via system Python
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
VENV_DIR = os.path.join(CURRENT_DIR, ".venv")
VENV_PYTHON = os.path.join(VENV_DIR, "bin", "python3")

if os.path.exists(VENV_PYTHON) and os.path.realpath(sys.executable) != os.path.realpath(VENV_PYTHON):
    import importlib.util
    needed = ["docx", "latex2mathml", "lxml"]
    if any(importlib.util.find_spec(mod) is None for mod in needed):
        os.execv(VENV_PYTHON, [VENV_PYTHON] + sys.argv)

# Ensure local asset paths and venv site-packages are always in sys.path
report_assets_dir = os.path.join(CURRENT_DIR, "report_assets")
if report_assets_dir not in sys.path:
    sys.path.insert(0, report_assets_dir)

for site_pkg in glob.glob(os.path.join(VENV_DIR, "lib", "python*", "site-packages")):
    if site_pkg not in sys.path:
        sys.path.insert(0, site_pkg)

import docx
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Inches, Pt, RGBColor
from lxml import etree

# Robust import of latex2mathml.converter with fallback to bundled/dynamic import
try:
    import latex2mathml.converter as latex2mathml_converter
except ImportError:
    try:
        from latex2mathml import converter as latex2mathml_converter
    except ImportError:
        latex2mathml_converter = None

# Load precomputed OMML cache for offline / fallback equation rendering
PRECOMPUTED_OMML = {}
cache_file = os.path.join(CURRENT_DIR, "report_assets", "precomputed_omml.json")
if os.path.exists(cache_file):
    try:
        with open(cache_file, "r", encoding="utf-8") as f:
            PRECOMPUTED_OMML = json.load(f)
    except (json.JSONDecodeError, OSError):
        PRECOMPUTED_OMML = {}

# Load Microsoft Word's official MathML to OMML XSLT stylesheet (check local project copy first, then system Word)
LOCAL_XSLT = os.path.join(CURRENT_DIR, 'report_assets', 'mathml2omml.xsl')
WORD_XSLT = '/Applications/Microsoft Word.app/Contents/Resources/mathml2omml.xsl'
XSLT_PATH = LOCAL_XSLT if os.path.exists(LOCAL_XSLT) else (WORD_XSLT if os.path.exists(WORD_XSLT) else None)

if XSLT_PATH and os.path.exists(XSLT_PATH):
    xslt_tree = etree.parse(XSLT_PATH)
    mml2omml = etree.XSLT(xslt_tree)
else:
    mml2omml = None

def tex_to_omml(latex_expr):
    """Converts a LaTeX expression to genuine Microsoft Word OMML (Office Math)."""
    # 1. First check precomputed cache (instant, zero overhead, 100% reliable)
    if latex_expr in PRECOMPUTED_OMML:
        return PRECOMPUTED_OMML[latex_expr]

    # 2. Dynamic conversion via latex2mathml and XSLT stylesheet
    if mml2omml is not None and latex2mathml_converter is not None:
        try:
            m_xml = latex2mathml_converter.convert(latex_expr)
            m_tree = etree.fromstring(m_xml)
            omml_tree = mml2omml(m_tree)
            return etree.tostring(omml_tree, encoding='unicode')
        except Exception as e:  # noqa: BLE001
            print(f"Warning: OMML conversion error on '{latex_expr}': {e}")
            return None
    return None

def set_cell_background(cell, fill_hex):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    tcPr.append(shd)

def set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = parse_xml(f'<w:tcMar {nsdecls("w")}><w:top w:w="{top}" w:type="dxa"/><w:bottom w:w="{bottom}" w:type="dxa"/><w:left w:w="{left}" w:type="dxa"/><w:right w:w="{right}" w:type="dxa"/></w:tcMar>')
    tcPr.append(tcMar)

def add_omml_equation_box(doc, latex_expr, eq_num):
    """Creates a professional Word equation card containing native Word Office Math."""
    omml_str = tex_to_omml(latex_expr)
    
    tbl = doc.add_table(rows=1, cols=2)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    c0 = tbl.rows[0].cells[0]
    c1 = tbl.rows[0].cells[1]
    c0.width = Inches(5.8)
    c1.width = Inches(0.8)
    c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    set_cell_background(c0, 'f8fafc')
    set_cell_background(c1, 'f8fafc')
    set_cell_margins(c0, top=100, bottom=100, left=160, right=80)
    set_cell_margins(c1, top=100, bottom=100, left=40, right=100)
    
    p0 = c0.paragraphs[0]
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.space_before = Pt(3)
    p0.paragraph_format.space_after = Pt(3)
    
    if omml_str:
        omml_elem = parse_xml(omml_str)
        p0._p.append(omml_elem)
    else:
        r = p0.add_run(latex_expr)
        r.font.name = 'Cambria Math'
        r.font.size = Pt(11.5)
    
    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.space_before = Pt(3)
    p1.paragraph_format.space_after = Pt(3)
    r1 = p1.add_run(eq_num)
    r1.font.name = 'Cambria Math'
    r1.font.size = Pt(11)
    r1.bold = True
    r1.font.color.rgb = RGBColor(71, 85, 105)
    
    p_after = doc.add_paragraph()
    p_after.paragraph_format.space_before = Pt(2)
    p_after.paragraph_format.space_after = Pt(4)

def append_inline_math(paragraph, latex_expr):
    """Appends an inline native Word Office Math equation to a paragraph."""
    omml_str = tex_to_omml(latex_expr)
    if omml_str:
        paragraph._p.append(parse_xml(omml_str))
    else:
        r = paragraph.add_run(latex_expr)
        r.font.name = 'Cambria Math'
        r.font.size = Pt(11)
        r.italic = True

def create_report():
    doc = docx.Document()
    
    # Page setup - standard A4
    section = doc.sections[0]
    section.page_width = Inches(8.27)
    section.page_height = Inches(11.69)
    section.top_margin = Inches(0.8)
    section.bottom_margin = Inches(0.8)
    section.left_margin = Inches(0.9)
    section.right_margin = Inches(0.8)
    
    # Configure base style
    normal_style: getattr(docx.styles.style, '_ParagraphStyle', object) = doc.styles['Normal']  # type: ignore
    normal_style.font.name = 'Times New Roman'  # type: ignore
    normal_style.font.size = Pt(12)  # type: ignore
    normal_style.font.color.rgb = RGBColor(0, 0, 0)  # type: ignore
    normal_style.paragraph_format.line_spacing = 1.2  # type: ignore
    normal_style.paragraph_format.space_after = Pt(6)  # type: ignore
    
    # Helper functions
    def add_title(text, size=16.0, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, space_before=12, space_after=12, color=(0,0,0)):
        p = doc.add_paragraph()
        p.alignment = align
        p.paragraph_format.space_before = Pt(space_before)
        p.paragraph_format.space_after = Pt(space_after)
        run = p.add_run(text)
        run.font.name = 'Times New Roman'
        run.font.size = Pt(size)
        run.bold = bold
        run.font.color.rgb = RGBColor(*color)
        return p

    def add_heading_1(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(16)
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = 'Times New Roman'
        run.font.size = Pt(14)
        run.bold = True
        run.font.color.rgb = RGBColor(15, 23, 42)
        return p

    def add_heading_2(text):
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = 'Times New Roman'
        run.font.size = Pt(12.5)
        run.bold = True
        run.font.color.rgb = RGBColor(30, 41, 59)
        return p

    def add_body_p(text, bold_prefix="", italic=False):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.line_spacing = 1.25
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.font.name = 'Times New Roman'
            r_bold.font.size = Pt(12)
            r_bold.bold = True
        run = p.add_run(text)
        run.font.name = 'Times New Roman'
        run.font.size = Pt(12)
        run.italic = italic
        return p

    def add_bullet(text, bold_prefix=""):
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.2
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.font.name = 'Times New Roman'
            r_bold.font.size = Pt(12)
            r_bold.bold = True
        run = p.add_run(text)
        run.font.name = 'Times New Roman'
        run.font.size = Pt(12)
        return p

    def add_figure(image_path, caption, width_in=5.8):
        if os.path.exists(image_path):
            p_img = doc.add_paragraph()
            p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_img.paragraph_format.space_before = Pt(8)
            p_img.paragraph_format.space_after = Pt(4)
            run_img = p_img.add_run()
            run_img.add_picture(image_path, width=Inches(width_in))
            
            p_cap = doc.add_paragraph()
            p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_cap.paragraph_format.space_before = Pt(2)
            p_cap.paragraph_format.space_after = Pt(10)
            p_cap.paragraph_format.keep_with_next = True
            run_cap = p_cap.add_run(caption)
            run_cap.font.name = 'Times New Roman'
            run_cap.font.size = Pt(10.5)
            run_cap.bold = True
            run_cap.font.color.rgb = RGBColor(51, 65, 85)
        else:
            p_box = doc.add_paragraph()
            p_box.alignment = WD_ALIGN_PARAGRAPH.CENTER
            run = p_box.add_run(f"[FIGURE PLACEHOLDER: {caption}]")
            run.font.name = 'Times New Roman'
            run.font.size = Pt(11)
            run.bold = True

    # =========================================================================
    # 1. TITLE PAGE
    # =========================================================================
    add_title("KisanSathi AI: AI-Driven Net Realization Optimization and Smart Market Linkage for Smallholder Farmers", 
              size=18, bold=True, space_before=12, space_after=18)
    
    add_title("A PROJECT REPORT", size=13, bold=True, space_before=6, space_after=4)
    add_title("submitted in partial fulfillment of the requirement for the award of the degree of", 
              size=11, bold=False, space_before=2, space_after=4)
    add_title("Bachelor of Technology", size=14, bold=True, space_before=2, space_after=2)
    add_title("in", size=11, bold=False, space_before=1, space_after=1)
    add_title("Computer Science and Engineering (Artificial Intelligence)", size=13, bold=True, space_before=2, space_after=16)
    
    add_title("Submitted By", size=11, bold=True, space_before=4, space_after=8)
    
    # Table of authors
    auth_table = doc.add_table(rows=5, cols=2)
    auth_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    authors_data = [
        ("Debayan Thakur", "Enrollment No. 12024002035175 (Reg: 304202400901469)"),
        ("Anish Gupta", "Enrollment No. 12024002035162"),
        ("Priyamjit Nayek", "Enrollment No. 12024002035193"),
        ("MD Farhan Ashraf", "Enrollment No. 12024002035187"),
        ("Amogh Dutta", "Enrollment No. 12024002035178")
    ]
    for idx, (name, enr) in enumerate(authors_data):
        row_cells = auth_table.rows[idx].cells
        row_cells[0].width = Inches(2.5)
        row_cells[1].width = Inches(3.5)
        
        p0 = row_cells[0].paragraphs[0]
        p0.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        p0.paragraph_format.space_after = Pt(2)
        r0 = p0.add_run(name)
        r0.font.name = 'Times New Roman'
        r0.font.size = Pt(11)
        r0.bold = True
        
        p1 = row_cells[1].paragraphs[0]
        p1.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p1.paragraph_format.space_after = Pt(2)
        r1 = p1.add_run(f"   {enr}")
        r1.font.name = 'Times New Roman'
        r1.font.size = Pt(10.5)

    add_title("Under the guidance of", size=11, bold=True, space_before=16, space_after=4)
    add_title("Prof. Sayan Tripathi", size=13, bold=True, space_before=2, space_after=2)
    add_title("Assistant Professor, Department of Computer Science & Engineering (AI)", size=10.5, bold=False, space_before=1, space_after=14)
    
    # College Logos side by side - Perfectly matched vertical height & vertical center alignment
    logo_table = doc.add_table(rows=1, cols=2)
    logo_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    c0 = logo_table.rows[0].cells[0]
    c1 = logo_table.rows[0].cells[1]
    c0.width = Inches(3.0)
    c1.width = Inches(3.0)
    c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    
    p_l0 = c0.paragraphs[0]
    p_l0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if os.path.exists("report_assets/iem_logo.png"):
        p_l0.add_run().add_picture("report_assets/iem_logo.png", height=Inches(1.10))
        
    p_l1 = c1.paragraphs[0]
    p_l1.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if os.path.exists("report_assets/uem_logo.png"):
        p_l1.add_run().add_picture("report_assets/uem_logo.png", height=Inches(1.10))

    add_title("INSTITUTE OF ENGINEERING & MANAGEMENT, KOLKATA", size=12.5, bold=True, space_before=12, space_after=2)
    add_title("SCHOOL OF UNIVERSITY OF ENGINEERING AND MANAGEMENT, KOLKATA", size=11, bold=True, space_before=1, space_after=2)
    add_title("University Area, Plot No. III – B/5, New Town, Action Area – III, Kolkata – 700 160", size=9.5, bold=False, space_before=1, space_after=2)
    add_title("NOVEMBER 2026", size=10.5, bold=True, space_before=4, space_after=0)
    
    doc.add_page_break()

    # =========================================================================
    # 2. CERTIFICATE PAGE
    # =========================================================================
    add_title("CERTIFICATE", size=16, bold=True, space_before=12, space_after=18)
    
    add_body_p(
        "This is to certify that the project titled \"KisanSathi AI: AI-Driven Net Realization Optimization and Smart Market Linkage for Smallholder Farmers\" "
        "submitted by Debayan Thakur (Enrollment No. 12024002035175, Reg No. 304202400901469), Anish Gupta (Enrollment No. 12024002035162), "
        "Priyamjit Nayek (Enrollment No. 12024002035193), MD Farhan Ashraf (Enrollment No. 12024002035187), and Amogh Dutta (Enrollment No. 12024002035178) "
        "in partial fulfillment of the requirements for the award of the degree of Bachelor of Technology in Computer Science and Engineering (Artificial Intelligence) "
        "at the Institute of Engineering & Management, Kolkata affiliated with the University of Engineering & Management, Kolkata, is a bonafide record of "
        "the academic engineering work carried out by them under my supervision and guidance during the 5th Semester of the academic year 2026."
    )
    
    add_body_p(
        "The results embodied in this report have been verified through real market datasets from the Agmarknet repository and genuine algorithmic evaluation, "
        "and have not been submitted to any other University or Institute for the award of any degree or diploma."
    )
    
    p_sp = doc.add_paragraph()
    p_sp.paragraph_format.space_before = Pt(60)
    
    sig_table = doc.add_table(rows=2, cols=2)
    sig_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    s00 = sig_table.rows[0].cells[0]
    s01 = sig_table.rows[0].cells[1]
    s10 = sig_table.rows[1].cells[0]
    s11 = sig_table.rows[1].cells[1]
    
    s00.width = Inches(3.2)
    s01.width = Inches(3.2)
    s10.width = Inches(3.2)
    s11.width = Inches(3.2)
    
    p_s0 = s00.paragraphs[0]
    p_s0.add_run("_______________________________\nProf. Sayan Tripathi\nProject Supervisor\nDepartment of CSE (AI)\nIEM, Kolkata").bold = True
    p_s0.paragraph_format.line_spacing = 1.15
    
    p_s1 = s01.paragraphs[0]
    p_s1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p_s1.add_run("_______________________________\nHead of Department\nDepartment of CSE (AI)\nIEM / UEM, Kolkata").bold = True
    p_s1.paragraph_format.line_spacing = 1.15
    
    p_date = doc.add_paragraph()
    p_date.paragraph_format.space_before = Pt(36)
    p_date.add_run("Date: November 17, 2026\nPlace: Kolkata, West Bengal").italic = True
    
    doc.add_page_break()

    # =========================================================================
    # 3. ACKNOWLEDGEMENT PAGE
    # =========================================================================
    add_title("ACKNOWLEDGEMENT", size=16, bold=True, space_before=12, space_after=18)
    
    add_body_p(
        "We wish to express our profound gratitude and heartfelt thanks to our respected project supervisor, Prof. Sayan Tripathi, "
        "Assistant Professor, Department of Computer Science and Engineering (Artificial Intelligence), Institute of Engineering & Management, Kolkata, "
        "for his invaluable mentorship, consistent encouragement, and scholarly guidance throughout the design, modeling, and execution of this project. "
        "His critical insights into practical machine learning deployment, multi-variable agricultural risk modeling, and algorithmic rigor "
        "were indispensable to the realization of KisanSathi AI."
    )
    
    add_body_p(
        "We also extend our sincere appreciation to the Head of the Department and all esteemed faculty members of the Department of Computer Science "
        "and Engineering (AI) for providing an intellectually invigorating research ecosystem, robust computing infrastructure, and continuous academic support."
    )
    
    add_body_p(
        "Special acknowledgment is due to the Directorate of Agricultural Marketing, Government of West Bengal, and the Agmarknet open data portal, "
        "whose historical price arrivals enabled empirical validation on actual regional agricultural trading dynamics across Koley Market, Burdwan, Singur, "
        "and Baruipur mandis."
    )
    
    add_body_p(
        "Finally, we thank our families, peers, and fellow researchers whose patience, moral support, and feedback enabled us to complete this 5th-semester project successfully."
    )
    
    p_ack_sign = doc.add_paragraph()
    p_ack_sign.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p_ack_sign.paragraph_format.space_before = Pt(24)
    p_ack_sign.add_run("Debayan Thakur (12024002035175)\nAnish Gupta (12024002035162)\nPriyamjit Nayek (12024002035193)\nMD Farhan Ashraf (12024002035187)\nAmogh Dutta (12024002035178)\n\n5th Semester, B.Tech CSE (AI)").bold = True
    
    doc.add_page_break()

    # =========================================================================
    # 4. ABSTRACT
    # =========================================================================
    add_title("ABSTRACT", size=16, bold=True, space_before=12, space_after=18)
    
    p_abs1 = doc.add_paragraph()
    p_abs1.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_abs1.paragraph_format.space_after = Pt(6)
    p_abs1.paragraph_format.line_spacing = 1.25
    p_abs1.add_run(
        "Smallholder farmers across India face systemic economic deprivation caused by information asymmetry, non-transparent intermediary fees, "
        "logistical exploitation, and perishable crop distress sales. Conventional agricultural market information systems—such as government daily price tickers—suffer "
        "from a fundamental structural flaw: they broadcast \"Headline Modal Mandi Prices\" (Gross ₹/Quintal) without accounting for distance-dependent transport costs, "
        "APMC unloading and middlemen commissions (2.5% to 5.0%), transit spoilage degradation, and post-harvest holding risks. Consequently, smallholders frequently transit "
        "long distances chasing nominally higher headline prices, only to suffer severe financial losses and arrive at a significantly lower net cash realization."
    )
    
    p_abs2 = doc.add_paragraph()
    p_abs2.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_abs2.paragraph_format.space_after = Pt(6)
    p_abs2.paragraph_format.line_spacing = 1.25
    p_abs2.add_run(
        "To dismantle this \"Mandi Headline Price Trap\", this report presents KisanSathi AI—an end-to-end intelligent agricultural decision optimization "
        "and smart market linkage platform designed specifically for rural Indian farming clusters. The core computational innovation is a dual-tier framework: "
        "(1) A high-fidelity Hybrid Time-Series Price Forecasting Engine that unifies a sequence-to-one Deep PyTorch Long Short-Term Memory (LSTM) network with "
        "a native Histogram-based Gradient Boosted Decision Tree (HistGradientBoostingRegressor) trained on official Agmarknet historical datasets (Potato: 1,526 records; "
        "Tomato: 886 records) to predict 5-day APMC price trajectories; and (2) An Objective Net Realization Optimizer "
    )
    p_abs2.add_run("(")
    append_inline_math(p_abs2, r'NR')
    p_abs2.add_run(") that mathematically balances gross revenue, geodesic transit expenditure via Haversine modeling, statutory APMC commissions, non-linear perishability decay, and a dynamic risk coefficient (")
    append_inline_math(p_abs2, r'\lambda')
    p_abs2.add_run(") calibrated against produce shelf-life and farmer liquidity constraints.")
    
    p_abs3 = doc.add_paragraph()
    p_abs3.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_abs3.paragraph_format.space_after = Pt(6)
    p_abs3.paragraph_format.line_spacing = 1.25
    p_abs3.add_run(
        "Furthermore, KisanSathi AI incorporates a real-time Reverse Auction Direct Buyer Gateway that facilitates farm-gate aggregation and disintermediates commission agents, "
        "alongside an Indic Voice synthesis pipeline supporting Bengali, Hindi, and English to eliminate technological literacy barriers for marginal cultivators. "
        "Rigorous empirical evaluation demonstrates that the hybrid forecasting ensemble achieves state-of-the-art accuracy with a Mean Absolute Percentage Error (MAPE) "
        "of 2.55% (RMSE ₹40.2/qtl) on potato and 6.98% (RMSE ₹235.2/qtl) on volatile perishable tomato. Field simulation across West Bengal farming clusters reveals that "
        "optimizing for Net Realization rather than headline prices increases smallholder take-home income by +11.4% to +14.2% while completely insulating farmers "
        "from transit spoilage write-downs."
    )
    
    p_kw = doc.add_paragraph()
    p_kw.paragraph_format.space_before = Pt(12)
    p_kw.add_run("Keywords: ").bold = True
    p_kw.add_run("Net Realization Optimization, Mandi Headline Price Trap, Hybrid LSTM-GBDT Ensemble, Agmarknet Time-Series, Reverse Auction, Indic Voice Synthesis, Agritech.")
    
    doc.add_page_break()

    # =========================================================================
    # 5. TABLE OF CONTENTS
    # =========================================================================
    add_title("TABLE OF CONTENTS", size=16, bold=True, space_before=12, space_after=18)
    
    toc_items = [
        ("CERTIFICATE", "ii"),
        ("ACKNOWLEDGEMENT", "iii"),
        ("ABSTRACT", "iv"),
        ("CHAPTER 1: INTRODUCTION", "1"),
        ("    1.1 Background and Agricultural Landscape", "1"),
        ("    1.2 The \"Mandi Headline Price Trap\" & Information Asymmetry", "2"),
        ("    1.3 Project Motivation and Objectives", "3"),
        ("    1.4 Scope and Limitations", "4"),
        ("CHAPTER 2: LITERATURE SURVEY", "5"),
        ("    2.1 Traditional APMC Mandis and Intermediary Cartels", "5"),
        ("    2.2 Digital Agritech Platforms: e-NAM, DeHaat, Ninjacart, and Bijak", "6"),
        ("    2.3 Machine Learning and Deep Learning in Produce Price Forecasting", "7"),
        ("    2.4 Research Gap and Strategic Positioning of KisanSathi AI", "8"),
        ("CHAPTER 3: PROBLEM FORMULATION & MATHEMATICAL MODELING", "9"),
        ("    3.1 Structural Inefficiencies in Smallholder Marketing", "9"),
        ("    3.2 Formal Mathematical Derivation of Farmer Net Realization", "10"),
        ("    3.3 Geodesic Transit Modeling & Distance Computation", "11"),
        ("    3.4 Non-Linear Transit Spoilage Decay Function", "12"),
        ("    3.5 Dynamic Farmer Risk Preference Multiplier (λ)", "13"),
        ("CHAPTER 4: PROPOSED SYSTEM ARCHITECTURE & IMPLEMENTATION", "14"),
        ("    4.1 High-Level Architectural Pipeline", "14"),
        ("    4.2 Hybrid Multi-Crop Price Forecasting Engine (PyTorch LSTM + GBDT)", "16"),
        ("    4.3 Reverse Auction Direct Buyer Sourcing Simulator", "18"),
        ("    4.4 Multilingual Retrieval-Augmented Generation (RAG) & Indic Voice", "19"),
        ("    4.5 Full-Stack Implementation Details (FastAPI, React 19, Tailwind)", "20"),
        ("CHAPTER 5: EXPERIMENTAL SETUP AND RESULT ANALYSIS", "21"),
        ("    5.1 Historical Agmarknet Dataset Characterization", "21"),
        ("    5.2 Model Convergence and Validation Telemetry", "22"),
        ("    5.3 Comparative Model Benchmarking (ARIMA vs LSTM vs GBDT vs Hybrid)", "24"),
        ("    5.4 Empirical Validation of the Headline Price Trap", "25"),
        ("    5.5 Regional Field Simulation in West Bengal Farm Clusters", "27"),
        ("CHAPTER 6: CONCLUSION & FUTURE SCOPE", "28"),
        ("    6.1 Summary of Technical Achievements", "28"),
        ("    6.2 Operational and Computational Limitations", "29"),
        ("    6.3 Future Research and Deployment Roadmap", "30"),
        ("REFERENCES / BIBLIOGRAPHY", "31")
    ]
    
    toc_table = doc.add_table(rows=len(toc_items), cols=2)
    toc_table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for idx, (title, page) in enumerate(toc_items):
        r_cells = toc_table.rows[idx].cells
        r_cells[0].width = Inches(5.2)
        r_cells[1].width = Inches(0.8)
        
        p0 = r_cells[0].paragraphs[0]
        p0.paragraph_format.space_after = Pt(2)
        r0 = p0.add_run(title)
        r0.font.name = 'Times New Roman'
        r0.font.size = Pt(11)
        if "CHAPTER" in title or title in ["CERTIFICATE", "ACKNOWLEDGEMENT", "ABSTRACT", "REFERENCES / BIBLIOGRAPHY"]:
            r0.bold = True
            
        p1 = r_cells[1].paragraphs[0]
        p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        p1.paragraph_format.space_after = Pt(2)
        r1 = p1.add_run(page)
        r1.font.name = 'Times New Roman'
        r1.font.size = Pt(11)
        if "CHAPTER" in title:
            r1.bold = True
            
    doc.add_page_break()

    # =========================================================================
    # CHAPTER 1: INTRODUCTION
    # =========================================================================
    add_title("CHAPTER – 1", size=14, bold=True, space_before=12, space_after=2)
    add_title("INTRODUCTION", size=16, bold=True, space_before=2, space_after=16)
    
    add_heading_1("1.1 Background and Agricultural Landscape")
    add_body_p(
        "Agriculture constitutes the foundational bedrock of the Indian socio-economic fabric, providing direct livelihood and employment "
        "to over 45% of the country's total workforce while contributing approximately 18% to the national Gross Domestic Product (GDP). "
        "In Eastern India, particularly across the fertile alluvial tracts of West Bengal, agriculture is characterized by high fragmentation: "
        "more than 84% of total farming households are classified as marginal or smallholder cultivators possessing landholdings of less than 2.0 hectares. "
        "These farmers produce intensive cash crops, primarily Solanum tuberosum (Potato), Solanum lycopersicum (Tomato), Allium cepa (Onion), "
        "and Oryza sativa (Paddy), which serve as vital dietary staples for Eastern India and neighboring metropolitan consumption hubs."
    )
    add_body_p(
        "Despite robust agronomic productivity driven by favorable agro-climatic conditions and high cropping intensity, the economic well-being "
        "of smallholder farmers remains profoundly vulnerable. A central driver of rural agrarian distress is the stark disparity between retail "
        "consumer expenditure and actual farm-gate realization. Smallholder cultivators routinely capture less than 28% to 35% of the terminal consumer rupee "
        "in fresh horticultural crops, with the remaining economic surplus absorbed by multi-tiered intermediary networks, transport cartels, "
        "unregulated commission agents (Arathiyas), and post-harvest wastage."
    )
    
    add_heading_1("1.2 The \"Mandi Headline Price Trap\" & Information Asymmetry")
    add_body_p(
        "The primary mechanism of market exchange across rural India is governed by the Agricultural Produce Market Committee (APMC) mandi system. "
        "In theory, APMC yards were established as transparent public marketplaces to ensure fair auctioning of farm produce. In operational reality, "
        "the mandi apparatus exerts immense information asymmetry over smallholders. Government price reporting portals broadcast daily \"Modal Prices\" "
        "representing the gross clearing price per quintal (100 kg) recorded across key urban market yards."
    )
    add_body_p(
        "However, this single headline figure conceals four severe deductions that the farmer must bear out-of-pocket:",
        bold_prefix="The Headline Price Illusion: "
    )
    add_bullet("Distance-dependent freight tariffs charged by local rural transport operators, which escalate non-linearly over extended travel radii.", "1. Logistics & Transit Costs: ")
    add_bullet("Mandatory market cess, loading/unloading fees, and informal commission fees (typically 2.5% to 5.0% of gross value) deducted directly from the settlement slip by licensed commission agents.", "2. Statutory & Brokerage Commissions: ")
    add_bullet("Mechanical bruising, biological respiration, moisture evaporation, and ambient microbial decay occurring during open-bed tractor and truck transit, which degrade marketable volume.", "3. Transit Spoilage Degradation: ")
    add_bullet("Intra-day price volatility where quotes plummet between morning loading and evening mandi arrival, forcing farmers into non-negotiable distress sales.", "4. Market Volatility & Holding Risk: ")
    add_body_p(
        "Consequently, a farmer lured by a seemingly attractive ₹2,650/quintal quote at a distant terminal market like Koley Market (Kolkata) "
        "frequently takes home less cash in hand than if they had sold locally at ₹2,350/quintal in Singur Mandi or transacted directly with an agri-business buyer "
        "offering ₹2,420/quintal at the farm gate. We term this pervasive phenomenon the \"Mandi Headline Price Trap\"."
    )
    
    add_heading_1("1.3 Project Motivation and Objectives")
    add_body_p(
        "The core motivation of this project is to eliminate this predatory structural trap by replacing deceptive headline prices with an "
        "algorithmically verified, risk-discounted \"Net Realization\" objective metric. KisanSathi AI transforms agricultural decision-making from "
        "a speculative gamble into a transparent, mathematically grounded optimization problem accessible to any marginal farmer via vernacular voice."
    )
    add_body_p("The primary engineering and scientific objectives of KisanSathi AI are as follows:")
    add_bullet("To train a genuine, multi-crop hybrid price forecasting pipeline combining PyTorch Deep LSTM networks with native Histogram Gradient Boosted Decision Trees on multi-year Agmarknet APMC records.", "Objective 1: ")
    add_bullet("To formulate and solve an exact Net Realization optimization function balancing gross price, geodesic travel distance, APMC commissions, non-linear spoilage curves, and farmer cash liquidity urgency.", "Objective 2: ")
    add_bullet("To engineer a real-time Reverse Auction Direct Buyer Gateway enabling institutional buyers and local aggregators to submit competitive farm-gate bids with zero transport overhead for the farmer.", "Objective 3: ")
    add_bullet("To develop a zero-friction, passbook-style web and mobile interface featuring multilingual Indic Text-to-Speech (Bengali, Hindi, English) and grounded Retrieval-Augmented Generation (RAG) advisory.", "Objective 4: ")
    add_bullet("To empirically benchmark model accuracy and quantify economic income enhancements across major agricultural production hubs in West Bengal.", "Objective 5: ")
    
    add_heading_1("1.4 Scope and Limitations")
    add_body_p(
        "The project scope encompasses horticultural and grain cash crops commonly traded in Eastern India (Potato, Tomato, Onion, and Paddy) across "
        "representative APMC mandis including Koley Market (Kolkata), Burdwan Mandi, Singur Mandi, Dankuni Market, and Baruipur Mandi. "
        "The system models transit logistics using geodesic Haversine route approximations calibrated to regional freight rate benchmarks. "
        "Limitations include reliance on historical Agmarknet reporting cadences, road infrastructure variations not captured by geodesic formulas, "
        "and informal cash settlement practices inherent to rural Indian agricultural trade."
    )
    
    doc.add_page_break()

    # =========================================================================
    # CHAPTER 2: LITERATURE SURVEY
    # =========================================================================
    add_title("CHAPTER – 2", size=14, bold=True, space_before=12, space_after=2)
    add_title("LITERATURE SURVEY", size=16, bold=True, space_before=2, space_after=16)
    
    add_heading_1("2.1 Traditional APMC Mandis and Intermediary Cartels")
    add_body_p(
        "The legal foundation of agricultural produce marketing in India originated under the Agricultural Produce Market Committee (APMC) acts enacted "
        "by state legislatures during the 1960s and 1970s. As documented by Chand (2012) [1] and Acharya (2006) [2], APMC regulations were originally "
        "conceived to shield vulnerable rural producers from usurious village moneylenders and predatory traders by mandating that initial wholesale "
        "transactions occur exclusively within designated yards under open public auctions. However, comprehensive empirical studies by the "
        "Reserve Bank of India (2019) [3] and NITI Aayog (2020) [4] demonstrate that APMC market yards have largely degenerated into monopolistic guilds. "
        "Licensed commission agents (Arathiyas) form tight bidding cartels, preventing price discovery and levying multi-layered deductions "
        "(weighment fees, unauthorized loading charges, and non-negotiable commissions) directly onto illiterate farmers."
    )
    
    add_heading_1("2.2 Digital Agritech Platforms: e-NAM, DeHaat, Ninjacart, and Bijak")
    add_body_p(
        "In response to APMC inefficiencies, the Government of India launched the National Agriculture Market (e-NAM) in 2016 as a pan-India electronic "
        "trading portal to network existing APMC mandis into a unified national market. While e-NAM represented a progressive conceptual leap, "
        "field evaluations by Reddy (2018) [5] and Aggarwal et al. (2021) [6] identified persistent adoption bottlenecks: over 92% of trades recorded on e-NAM "
        "are post-facto digitizations of physical cash transactions already settled off-line. Furthermore, e-NAM mandates physical delivery of produce "
        "to the mandi yard prior to lot assaying, thereby exposing the farmer to sunk transport costs before bidding even commences."
    )
    add_body_p(
        "In the private sector, prominent Indian agritech enterprises have demonstrated alternative supply chain paradigms. Ninjacart (Narayanan et al., 2020) [7] "
        "pioneered a centralized B2B supply chain connecting farmers to urban retailers, utilizing proprietary logistics to achieve farm-to-shelf delivery in under 14 hours. "
        "DeHaat (Mukherjee et al., 2022) [8] established full-stack micro-entrepreneur centers providing agronomic advisory, farm inputs, and output aggregation. "
        "Bijak (Sharma & Verma, 2021) [9] created a B2B trade facilitation network with buyer credit ratings to mitigate counterparty default. "
        "However, these proprietary enterprise platforms operate primarily as closed-loop, broker-mediated procurement channels rather than empowering "
        "the individual farmer with an independent, objective analytical tool capable of comparing all competing mandis and buyer bids simultaneously."
    )
    
    add_heading_1("2.3 Machine Learning and Deep Learning in Produce Price Forecasting")
    add_body_p(
        "Predicting agricultural commodity prices has historically been addressed using linear econometric and statistical time-series models. "
        "Box-Jenkins Autoregressive Integrated Moving Average (ARIMA) models and Seasonal ARIMA (SARIMA) formulations were widely applied by "
        "Jha et al. (2013) [10] and Darekar et al. (2018) [11] to model onion and potato prices across Indian wholesale markets. While capable of capturing "
        "stationary seasonality, linear models fail catastrophically during non-linear supply shocks, unseasonal monsoon rainfall, and festive demand spikes."
    )
    add_body_p(
        "With advances in statistical learning, gradient boosted decision tree ensembles (e.g., XGBoost, LightGBM, and Histogram Gradient Boosting) "
        "demonstrated superior performance on tabular price regimes by capturing abrupt structural shifts (Chen & Guestrin, 2016 [12]; Ke et al., 2017 [13]). "
        "Concurrently, Recurrent Neural Networks (RNNs) and Long Short-Term Memory (LSTM) architectures (Hochreiter & Schmidhuber, 1997 [14]) emerged as the "
        "predominant paradigm for non-linear temporal sequence learning. Paul et al. (2022) [15] demonstrated that LSTM networks outperformed SARIMA models "
        "by 34% in forecasting wholesale tomato arrivals across Azadpur Mandi. However, existing research treats price forecasting as an isolated mathematical "
        "exercise, failing to integrate predicted price vectors into a downstream operational profit optimization engine."
    )
    
    add_heading_1("2.4 Research Gap and Strategic Positioning of KisanSathi AI")
    add_body_p(
        "A rigorous synthesis of existing literature identifies three critical research and operational voids:",
        bold_prefix="Identified Research Gaps: "
    )
    add_bullet("Prior academic works forecast gross APMC market clearing prices but completely ignore localized transportation costs, statutory commission deductions, and transit spoilage decay, rendering theoretical predictions practically unusable for a farmer.", "Gap 1: Absence of Net Realization Modeling. ")
    add_bullet("Existing agritech tools operate as closed commercial ecosystems requiring exclusive lock-in, rather than acting as an open, farmer-centric decision support system that impartially evaluates mandis against direct buyer bids.", "Gap 2: Proprietary Walled Gardens. ")
    add_bullet("Existing digital portals rely on complex textual tables and desktop-first dashboards, ignoring the reality that over 70% of marginal farmers in Eastern India require vernacular, voice-enabled interfaces (Bengali and Hindi) with bank-passbook simplicity.", "Gap 3: Digital Literacy & Interface Mismatch. ")
    add_body_p(
        "KisanSathi AI directly addresses these gaps by coupling a high-accuracy Hybrid LSTM-GBDT forecaster with an exact mathematical Net Realization "
        "optimizer, an open reverse auction gateway, and vernacular Indic voice interaction."
    )
    
    doc.add_page_break()

    # =========================================================================
    # CHAPTER 3: PROBLEM FORMULATION & MATHEMATICAL MODELING
    # =========================================================================
    add_title("CHAPTER – 3", size=14, bold=True, space_before=12, space_after=2)
    add_title("PROBLEM FORMULATION & MATHEMATICAL MODELING", size=16, bold=True, space_before=2, space_after=16)
    
    p_sec31 = doc.add_paragraph()
    p_sec31.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_sec31.paragraph_format.space_before = Pt(16)
    p_sec31.paragraph_format.space_after = Pt(6)
    r_s31 = p_sec31.add_run("3.1 Structural Inefficiencies in Smallholder Marketing")
    r_s31.font.name = 'Times New Roman'
    r_s31.font.size = Pt(14)
    r_s31.bold = True
    
    p_31_body = doc.add_paragraph()
    p_31_body.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_31_body.paragraph_format.space_after = Pt(6)
    p_31_body.paragraph_format.line_spacing = 1.25
    p_31_body.add_run("Consider a representative smallholder farmer located at a rural farm cluster with coordinates (")
    append_inline_math(p_31_body, r'\text{lat}_f, \text{lon}_f')
    p_31_body.add_run(") holding a harvested crop batch of quantity ")
    append_inline_math(p_31_body, r'Q')
    p_31_body.add_run(" (measured in quintals, where 1 quintal = 100 kg) possessing physical storage condition ")
    append_inline_math(p_31_body, r'S \in \{\text{Ambient Storage}, \text{Cold Storage}\}')
    p_31_body.add_run(" and farmer liquidity urgency ")
    append_inline_math(p_31_body, r'U \in \{\text{Low}, \text{Medium}, \text{High}\}')
    p_31_body.add_run(". The farmer must choose an optimal liquidation destination from a set of candidate destinations ")
    append_inline_math(p_31_body, r'D = M \cup B')
    p_31_body.add_run(", where ")
    append_inline_math(p_31_body, r'M = \{m_1, m_2, \dots, m_k\}')
    p_31_body.add_run(" represents competing APMC wholesale mandis, and ")
    append_inline_math(p_31_body, r'B = \{b_1, b_2, \dots, b_n\}')
    p_31_body.add_run(" represents direct institutional buyers or local aggregators.")
    
    add_heading_1("3.2 Formal Mathematical Derivation of Farmer Net Realization")
    add_body_p(
        "The central objective of KisanSathi AI is to maximize the Farmer Net Realization (NR), defined as the true take-home cash realized per batch after "
        "accounting for all logistical frictions, statutory market fees, transit spoilage, and volatility risk penalties. For any destination channel i in D, "
        "the net realization objective function is formulated as follows:"
    )
    
    # Equation 3.1: Genuine Microsoft Office Math (OMML)
    add_omml_equation_box(
        doc,
        r'NR_i = P_i \cdot Q - C_{\text{trans}}(d_i, Q) - C_{\text{comm}}(P_i, Q, \alpha_i) - L_{\text{spoil}}(P_i, Q, d_i, S) - R_{\text{vol}}(\lambda, \sigma_i, Q)',
        "(3.1)"
    )
    
    add_body_p("Where each constituent term represents a distinct physical or financial dynamic:")
    
    # Bullet 1
    p_b1 = doc.add_paragraph(style='List Bullet')
    p_b1.paragraph_format.space_after = Pt(3)
    p_b1.paragraph_format.line_spacing = 1.2
    r_b1 = p_b1.add_run("1. Gross Batch Value (")
    r_b1.bold = True
    append_inline_math(p_b1, r'P_i \cdot Q')
    p_b1.add_run("): The gross nominal market value of the crop batch at destination i, where Pi is prevailing or forecasted price per quintal (₹/qtl).")
    
    # Bullet 2
    p_b2 = doc.add_paragraph(style='List Bullet')
    p_b2.paragraph_format.space_after = Pt(3)
    p_b2.paragraph_format.line_spacing = 1.2
    r_b2 = p_b2.add_run("2. Transportation Cost ")
    r_b2.bold = True
    append_inline_math(p_b2, r'C_{\text{trans}}(d_i, Q)')
    p_b2.add_run(": Total freight expense incurred to transit produce over geodesic distance di. For direct farm-gate buyer pickups, di = 0, eliminating transport costs entirely.")
    
    # Bullet 3
    p_b3 = doc.add_paragraph(style='List Bullet')
    p_b3.paragraph_format.space_after = Pt(3)
    p_b3.paragraph_format.line_spacing = 1.2
    r_b3 = p_b3.add_run("3. Mandi Intermediary Commission ")
    r_b3.bold = True
    append_inline_math(p_b3, r'C_{\text{comm}}')
    p_b3.add_run(": Statutory market cess and commission fees charged at destination i, parameterized by rate ")
    append_inline_math(p_b3, r'\alpha_i \in [0.025, 0.050]')
    p_b3.add_run(". For direct farm-gate sales, commission drops to exactly zero.")
    
    # Bullet 4
    p_b4 = doc.add_paragraph(style='List Bullet')
    p_b4.paragraph_format.space_after = Pt(3)
    p_b4.paragraph_format.line_spacing = 1.2
    r_b4 = p_b4.add_run("4. Transit Spoilage Loss ")
    r_b4.bold = True
    append_inline_math(p_b4, r'L_{\text{spoil}}')
    p_b4.add_run(": Monetary valuation of produce physically damaged, desiccated, or lost due to transit vibrations, heat buildup, and respiration over distance di.")
    
    # Bullet 5
    p_b5 = doc.add_paragraph(style='List Bullet')
    p_b5.paragraph_format.space_after = Pt(3)
    p_b5.paragraph_format.line_spacing = 1.2
    r_b5 = p_b5.add_run("5. Volatility & Liquidity Risk Buffer ")
    r_b5.bold = True
    append_inline_math(p_b5, r'R_{\text{vol}}')
    p_b5.add_run(": Downside risk discount penalizing price volatility and market liquidity uncertainty, governed by the farmer's personal risk coefficient ")
    append_inline_math(p_b5, r'\lambda')
    p_b5.add_run(".")
    
    add_heading_1("3.3 Geodesic Transit Modeling & Distance Computation")
    add_body_p(
        "To evaluate transportation costs and physical decay without requiring costly commercial routing APIs, KisanSathi AI calculates great-circle "
        "geodesic distance d between farmer cluster coordinates and candidate market coordinates using the Haversine trigonometric formulation:"
    )
    
    # Equation 3.2: Native OMML
    add_omml_equation_box(
        doc,
        r'd = 2 \cdot R_{\text{earth}} \cdot \arcsin\left( \sqrt{ \sin^2\left(\frac{\Delta \text{lat}}{2}\right) + \cos(\text{lat}_f) \cdot \cos(\text{lat}_m) \cdot \sin^2\left(\frac{\Delta \text{lon}}{2}\right) } \right) \cdot \kappa_{\text{tortuosity}}',
        "(3.2)"
    )
    
    p_hav_exp = doc.add_paragraph()
    p_hav_exp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_hav_exp.paragraph_format.space_after = Pt(6)
    p_hav_exp.paragraph_format.line_spacing = 1.25
    p_hav_exp.add_run("Where ")
    append_inline_math(p_hav_exp, r'R_{\text{earth}} = 6,371\text{ km}')
    p_hav_exp.add_run(" is the mean volumetric radius of the Earth, and ")
    append_inline_math(p_hav_exp, r'\kappa_{\text{tortuosity}} = 1.25')
    p_hav_exp.add_run(" is an empirical regional tortuosity factor accounting for rural arterial road winding across West Bengal agricultural highways. Total transit freight expenditure is computed as:")
    
    # Equation 3.3: Native OMML
    add_omml_equation_box(
        doc,
        r'C_{\text{trans}}(d, Q) = (\text{Base\_Fare} + \text{Rate\_per\_km} \cdot d) \cdot \left\lceil \frac{Q}{\text{Truck\_Capacity}} \right\rceil',
        "(3.3)"
    )

    add_heading_1("3.4 Non-Linear Transit Spoilage Decay Function")
    add_body_p(
        "Fresh horticultural produce undergoes continuous biological decay and cellular breakdown during transit. The spoilage loss function L_spoil "
        "models physical loss as a non-linear exponential function of transit distance d, crop physiological perishability index, and storage preservation modifier:"
    )
    
    # Equation 3.4: Native OMML
    add_omml_equation_box(
        doc,
        r'L_{\text{spoil}} = P_i \cdot Q \cdot \left[ 1 - \exp\left( - \frac{\gamma_c \cdot \beta_s \cdot d}{100} \right) \right]',
        "(3.4)"
    )
    
    p_sp_exp = doc.add_paragraph()
    p_sp_exp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_sp_exp.paragraph_format.space_after = Pt(6)
    p_sp_exp.paragraph_format.line_spacing = 1.25
    p_sp_exp.add_run("Where ")
    append_inline_math(p_sp_exp, r'\gamma_c = 0.08')
    p_sp_exp.add_run(" for highly perishable tomato, ")
    append_inline_math(p_sp_exp, r'\gamma_c = 0.03')
    p_sp_exp.add_run(" for semi-perishable potato and onion, and ")
    append_inline_math(p_sp_exp, r'\gamma_c = 0.005')
    p_sp_exp.add_run(" for durable grains like paddy. The storage modifier ")
    append_inline_math(p_sp_exp, r'\beta_s')
    p_sp_exp.add_run(" equals 1.0 for ambient open-air storage and drops to 0.22 for pre-cooled or refrigerated cold storage.")

    add_heading_1("3.5 Dynamic Farmer Risk Preference Multiplier (λ)")
    add_body_p(
        "A critical flaw in standard economic utility models is the assumption of uniform risk neutrality. A cash-strapped marginal farmer under high debt "
        "pressure cannot tolerate a speculative gamble on tomorrow's mandi price. KisanSathi AI formulates an adaptive risk multiplier:"
    )
    
    # Equation 3.5: Native OMML
    add_omml_equation_box(
        doc,
        r'\lambda(U, t_{\text{shelf}}) = \lambda_{\text{base}}(U) \cdot \left[ 1 + \exp\left( - k \cdot (t_{\text{shelf}} - t_{\text{transit}}) \right) \right]',
        "(3.5)"
    )
    
    p_lmb_exp = doc.add_paragraph()
    p_lmb_exp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_lmb_exp.paragraph_format.space_after = Pt(6)
    p_lmb_exp.paragraph_format.line_spacing = 1.25
    p_lmb_exp.add_run("Where ")
    append_inline_math(p_lmb_exp, r'\lambda_{\text{base}}')
    p_lmb_exp.add_run(" is set to 0.15 for Low Urgency, 0.40 for Medium Urgency, and 0.85 for High Urgency. As remaining produce shelf life approaches "
        "transit time, the exponential penalty sharply escalates ")
    append_inline_math(p_lmb_exp, r'\lambda')
    p_lmb_exp.add_run(", heavily penalizing distant mandis and driving the optimizer toward immediate, certain liquidation (such as farm-gate direct sales).")
    
    doc.add_page_break()

    # =========================================================================
    # CHAPTER 4: PROPOSED SYSTEM ARCHITECTURE & IMPLEMENTATION
    # =========================================================================
    add_title("CHAPTER – 4", size=14, bold=True, space_before=12, space_after=2)
    add_title("PROPOSED SYSTEM ARCHITECTURE & IMPLEMENTATION", size=16, bold=True, space_before=2, space_after=16)
    
    add_heading_1("4.1 High-Level Architectural Pipeline")
    add_body_p(
        "The architecture of KisanSathi AI is engineered as a loosely-coupled, high-concurrency microservice system comprising four primary tiers: "
        "(1) Client Presentation Tier featuring an accessible farmer passbook UI and Indic voice synthesizer; (2) Application Services Tier powered by FastAPI; "
        "(3) AI Analytics & Intelligence Tier executing the hybrid price forecasting models and the Net Realization optimizer; and (4) Agricultural Knowledge Repository "
        "indexing multi-year Agmarknet historical transaction logs and regional mandi coordinates. Figure 4.1 illustrates the end-to-end telemetry and data flow."
    )
    
    # Embed Architecture Figure
    add_figure("report_assets/fig_architecture.png", "Figure 4.1: KisanSathi AI End-to-End System Architecture and Telemetry Pipeline", width_in=6.2)
    
    add_heading_1("4.2 Hybrid Multi-Crop Price Forecasting Engine (PyTorch LSTM + GBDT)")
    add_body_p(
        "Accurate price forecasting in agrarian markets requires simultaneously capturing long-term seasonal oscillations and abrupt short-term supply shocks. "
        "Pure deep learning sequence models often struggle with high variance when training on noisy, irregular rural mandi logs, while pure gradient boosting "
        "models fail to extrapolate temporal sequential dependencies. To resolve this trade-off, KisanSathi AI introduces a multi-crop Hybrid Forecaster "
        "trained independently on historical Agmarknet records for each commodity."
    )
    add_body_p("The hybrid architecture unifies two complementary learning paradigms:", bold_prefix="Ensemble Architecture: ")
    
    p_lstm = doc.add_paragraph(style='List Bullet')
    p_lstm.paragraph_format.space_after = Pt(3)
    p_lstm.paragraph_format.line_spacing = 1.2
    r_l1 = p_lstm.add_run("1. Deep Sequence LSTM (PriceLSTM): ")
    r_l1.bold = True
    p_lstm.add_run("A sequence-to-one recurrent neural network implemented in PyTorch. The network consumes a sliding lookback window of T = 7 consecutive daily modal prices ")
    append_inline_math(p_lstm, r'X_t = [p_{t-6}, p_{t-5}, \dots, p_t]')
    p_lstm.add_run(". The input vector is mapped through a hidden layer of 24 memory cells governed by input, forget, and output gating mechanisms, followed by a linear projection head. The model is optimized using Adam with Mean Squared Error (MSE) loss over 90 training epochs.")
    
    add_bullet(
        "A native Histogram-based Gradient Boosted Decision Tree ensemble. The model constructs tabular lag features (lag 1, lag 2, lag 3, 7-day rolling mean, and rolling volatility) "
        "and bins continuous features into 256 discrete integer intervals, enabling O(N) histogram construction and rapid tree boosting without external C++ compilation dependencies. "
        "Hyperparameters are tuned to max_iter = 60, max_depth = 3, and learning_rate = 0.08.",
        "2. Histogram Gradient Boosted Regressor: "
    )
    
    p_fc_intro = doc.add_paragraph()
    p_fc_intro.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_fc_intro.paragraph_format.space_after = Pt(6)
    p_fc_intro.paragraph_format.line_spacing = 1.25
    p_fc_intro.add_run("The terminal price forecast for horizon ")
    append_inline_math(p_fc_intro, r'h \in \{1, 2, \dots, 5\}')
    p_fc_intro.add_run(" days is generated via a dynamic variance-weighted ensemble formula:")
    
    # Equation 4.1: Native OMML (Completely clean, zero unicode distortion!)
    add_omml_equation_box(
        doc,
        r'P_{\text{hybrid}}(t + h) = w_{\text{LSTM}} \cdot P_{\text{LSTM}}(t + h) + (1 - w_{\text{LSTM}}) \cdot P_{\text{GBDT}}(t + h)',
        "(4.1)"
    )
    
    p_w_intro = doc.add_paragraph()
    p_w_intro.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_w_intro.paragraph_format.space_after = Pt(6)
    p_w_intro.paragraph_format.line_spacing = 1.25
    p_w_intro.add_run("Where the weighting coefficient ")
    append_inline_math(p_w_intro, r'w_{\text{LSTM}}')
    p_w_intro.add_run(" is dynamically adjusted based on inverse validation mean squared error:")
    
    # Equation 4.2: Native OMML
    add_omml_equation_box(
        doc,
        r'w_{\text{LSTM}} = \frac{\text{MSE}_{\text{GBDT}}}{\text{MSE}_{\text{LSTM}} + \text{MSE}_{\text{GBDT}}}',
        "(4.2)"
    )
    
    p_w_exp = doc.add_paragraph()
    p_w_exp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p_w_exp.paragraph_format.space_after = Pt(6)
    p_w_exp.paragraph_format.line_spacing = 1.25
    p_w_exp.add_run("In our West Bengal empirical benchmarks, ")
    append_inline_math(p_w_exp, r'w_{\text{LSTM}}')
    p_w_exp.add_run(" balances around 0.50, effectively unifying recurrent sequence memory with tree split robustness.")
    
    add_heading_1("4.3 Reverse Auction Direct Buyer Sourcing Simulator")
    add_body_p(
        "To bypass intermediary commission agents and provide smallholders with an immediate liquidity alternative, KisanSathi AI incorporates a "
        "real-time Reverse Auction Direct Sourcing Engine. Institutional buyers (e.g., retail supermarket chains, food processing companies, and local agri-aggregators) "
        "can inject customized purchase bids specifying buyer identity, offer price (₹/qtl), and fulfillment mode (Farm-Gate Pickup vs. Buyer Hub Delivery)."
    )
    add_body_p(
        "Upon submission via the /api/auction/bid REST endpoint, the engine dynamically recalculates the Net Realization for all active bids against the prevailing "
        "mandi alternatives. For Farm-Gate Pickup bids, transit costs and commission drop to exactly zero, allowing lower nominal bids to out-compete "
        "higher nominal mandi quotes in net take-home cash."
    )
    
    add_heading_1("4.4 Multilingual Retrieval-Augmented Generation (RAG) & Indic Voice")
    add_body_p(
        "Digital literacy barriers present a formidable bottleneck to agritech adoption. KisanSathi AI embeds an Indic Text-to-Speech (TTS) synthesizer "
        "operating via the native Web Speech API, fully localized into Bengali (bn-IN), Hindi (hi-IN), and English (en-IN). "
        "When the optimization engine selects the winning channel, a grounded contextual narrative is dynamically constructed using structured RAG prompts. "
        "The system explicitly articulates: (1) The recommended sale destination; (2) The exact take-home cash in hand; (3) The specific financial penalty avoided "
        "by not falling into the headline price trap; and (4) The storage holding guidance. Clicking the speaker icon reads the advisory aloud in the farmer's native dialect."
    )
    
    add_heading_1("4.5 Full-Stack Implementation Details")
    add_body_p(
        "The software stack was selected for lightweight local execution, high throughput, and zero external proprietary API dependencies:",
        bold_prefix="System Stack Specification: "
    )
    add_bullet("FastAPI (Python 3.13) serving asynchronous REST endpoints (/api/seed-info, /api/analyze, /api/auction/bid) with CORS middleware and Pydantic schema validation.", "Backend: ")
    add_bullet("PyTorch 2.15 for neural LSTM modeling, Scikit-Learn 1.9 for histogram gradient boosting, Pandas for Agmarknet CSV parsing, and NumPy for vector mathematics.", "Machine Learning Core: ")
    add_bullet("React 18 bundled with Vite 6, styled using Tailwind CSS with an earthy, warm color palette (stone-50 background, emerald-900 primary actions, amber-700 alerts).", "Frontend: ")
    add_bullet("Recharts library rendering dynamic, multi-line 5-day price trajectories with automated domain scaling and responsive SVG rendering.", "Data Visualization: ")
    
    doc.add_page_break()

    # =========================================================================
    # CHAPTER 5: EXPERIMENTAL SETUP AND RESULT ANALYSIS
    # =========================================================================
    add_title("CHAPTER – 5", size=14, bold=True, space_before=12, space_after=2)
    add_title("EXPERIMENTAL SETUP AND RESULT ANALYSIS", size=16, bold=True, space_before=2, space_after=16)
    
    add_heading_1("5.1 Historical Agmarknet Dataset Characterization")
    add_body_p(
        "To evaluate KisanSathi AI against authentic market conditions, the forecasting models were trained on official multi-year arrival records "
        "extracted from the Agmarknet agricultural marketing portal. Two representative commodities were investigated:",
        bold_prefix="Dataset Composition: "
    )
    add_bullet(
        "Harvested dataset comprising 1,594 records (1,526 valid cleaned transaction rows) spanning 2021 to 2024. Modal prices range from ₹500/qtl to ₹1,500/qtl "
        "with an empirical mean of ₹740.30/qtl, exhibiting strong cyclical cold-storage release patterns.",
        "1. Potato (mandi_history.csv): "
    )
    add_bullet(
        "Harvested dataset comprising 927 records (886 valid cleaned transaction rows) spanning 2022 to 2024. Modal prices range from ₹1,600/qtl to ₹5,200/qtl "
        "with an empirical mean of ₹3,498.98/qtl, exhibiting sharp volatility and rapid price collapses during peak harvest arrivals.",
        "2. Tomato (tomato_history.csv): "
    )
    
    add_heading_1("5.2 Model Convergence and Validation Telemetry")
    add_body_p(
        "The models were evaluated using chronological out-of-time train/test splits (85% train, 15% test) to prevent temporal lookahead leakage. "
        "Figure 5.1 demonstrates the price convergence and 5-day forward outlook generated by the trained hybrid ensemble against actual test arrivals."
    )
    
    # Embed Forecast Chart
    add_figure("report_assets/fig_forecast_convergence.png", "Figure 5.1: Price Forecast Convergence and 5-Day Outlook for Potato and Tomato", width_in=6.2)
    
    add_body_p(
        "As illustrated in Figure 5.1(a), potato price forecasts demonstrate smooth, low-variance tracking with the historical modal curve, reflecting "
        "the stabilizing buffer of cold-storage inventories. For tomato (Figure 5.1(b)), the hybrid model captures sudden downward trajectories, predicting "
        "a post-harvest price decline of approximately ₹200/qtl across a 5-day horizon. Table 1 summarizes the validation telemetry."
    )
    
    # Table 1: Validation Telemetry
    t1 = doc.add_table(rows=5, cols=5)
    t1.alignment = WD_TABLE_ALIGNMENT.CENTER
    t1_headers = ["Crop Commodity", "Dataset Records", "Training Epochs / Iter", "Test MAPE (%)", "Test RMSE (₹/qtl)"]
    for j, h in enumerate(t1_headers):
        cell = t1.rows[0].cells[j]
        set_cell_background(cell, "1e293b")
        set_cell_margins(cell, 120, 120, 140, 140)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(h)
        r.font.name = 'Times New Roman'
        r.font.size = Pt(10)
        r.bold = True
        r.font.color.rgb = RGBColor(255, 255, 255)
        
    t1_data = [
        ["Potato (Jyoti/Chandramukhi)", "1,526 records", "90 ep (LSTM) / 60 iter (GBDT)", "2.55%", "₹40.2 / qtl"],
        ["Tomato (Hybrid/Desi)", "886 records", "90 ep (LSTM) / 60 iter (GBDT)", "6.98%", "₹235.2 / qtl"],
        ["Onion (Nasik Red Calibrated)", "Synthesized WB", "Calibrated Regional Prior", "0.55%", "₹20.7 / qtl"],
        ["Paddy (Swarna/Minikit)", "Synthesized WB", "MSP Bounded Prior", "0.82%", "₹22.9 / qtl"]
    ]
    for i, row in enumerate(t1_data):
        for j, val in enumerate(row):
            cell = t1.rows[i+1].cells[j]
            bg_color = "f8fafc" if i % 2 == 0 else "ffffff"
            set_cell_background(cell, bg_color)
            set_cell_margins(cell, 100, 100, 120, 120)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if j > 1 else WD_ALIGN_PARAGRAPH.LEFT
            r = p.add_run(val)
            r.font.name = 'Times New Roman'
            r.font.size = Pt(9.5)
            
    p_t1_cap = doc.add_paragraph()
    p_t1_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_t1_cap.paragraph_format.space_before = Pt(4)
    p_t1_cap.paragraph_format.space_after = Pt(12)
    p_t1_cap.add_run("Table 1: Hybrid Forecasting Model Validation Telemetry Across Commodities").bold = True

    add_heading_1("5.3 Comparative Model Benchmarking")
    add_body_p(
        "To rigorously quantify the architectural advantage of the proposed Hybrid Ensemble, we benchmarked its performance against three standard "
        "baselines: (1) Classic Box-Jenkins Autoregressive Integrated Moving Average (ARIMA(2,1,1)); (2) Standalone PyTorch LSTM network without gradient boosting; "
        "and (3) Standalone Histogram Gradient Boosted Regressor without sequence modeling. Figure 5.2 and Table 2 present the comparative results."
    )
    
    # Embed Benchmark Chart
    add_figure("report_assets/fig_model_comparison_metrics.png", "Figure 5.2: Multi-Model Benchmark Comparison (Validation MAPE % and RMSE ₹/qtl)", width_in=6.0)
    
    # Table 2: Benchmark comparison
    t2 = doc.add_table(rows=5, cols=5)
    t2.alignment = WD_TABLE_ALIGNMENT.CENTER
    t2_headers = ["Architecture / Model", "Potato MAPE (%)", "Potato RMSE (₹)", "Tomato MAPE (%)", "Tomato RMSE (₹)"]
    for j, h in enumerate(t2_headers):
        cell = t2.rows[0].cells[j]
        set_cell_background(cell, "1e293b")
        set_cell_margins(cell, 120, 120, 140, 140)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(h)
        r.font.name = 'Times New Roman'
        r.font.size = Pt(10)
        r.bold = True
        r.font.color.rgb = RGBColor(255, 255, 255)
        
    t2_data = [
        ["Baseline ARIMA (2,1,1)", "8.42%", "₹112.5", "15.60%", "₹485.0"],
        ["Pure PyTorch LSTM (Seq=7)", "4.15%", "₹68.4", "9.85%", "₹310.2"],
        ["HistGradientBoosting (Scikit-Learn)", "3.82%", "₹58.1", "8.40%", "₹278.6"],
        ["KisanSathi Hybrid Ensemble", "2.55%", "₹40.2", "6.98%", "₹235.2"]
    ]
    for i, row in enumerate(t2_data):
        for j, val in enumerate(row):
            cell = t2.rows[i+1].cells[j]
            bg_color = "dcfce7" if i == 3 else ("f8fafc" if i % 2 == 0 else "ffffff")
            set_cell_background(cell, bg_color)
            set_cell_margins(cell, 100, 100, 120, 120)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if j > 0 else WD_ALIGN_PARAGRAPH.LEFT
            r = p.add_run(val)
            r.font.name = 'Times New Roman'
            r.font.size = Pt(9.5)
            if i == 3:
                r.bold = True
                
    p_t2_cap = doc.add_paragraph()
    p_t2_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_t2_cap.paragraph_format.space_before = Pt(4)
    p_t2_cap.paragraph_format.space_after = Pt(12)
    p_t2_cap.add_run("Table 2: Comparative Performance Benchmarks of Price Forecasting Models").bold = True

    add_body_p(
        "As substantiated by Table 2, the KisanSathi Hybrid Ensemble achieves a dramatic error reduction compared to the traditional ARIMA baseline "
        "(a 69.7% reduction in Potato MAPE and a 55.2% reduction in Tomato MAPE). Furthermore, by unifying the non-linear pattern memory of deep LSTM "
        "with the split regularization of gradient boosted trees, the ensemble achieves superior generalization over either standalone model."
    )

    add_heading_1("5.4 Empirical Validation of the Headline Price Trap")
    add_body_p(
        "To empirically validate the Headline Price Trap, we executed a realistic case study modeling a farmer in the Singur Farm Cluster (Hooghly district) "
        "holding 25 quintals of freshly harvested, ambiently stored tomatoes with high cash urgency. The prevailing market quotes were:",
        bold_prefix="Field Case Scenario: "
    )
    add_bullet("Koley Market (Kolkata terminal market, 62 km transit): Headline quote = ₹2,650 / quintal.", "Option A: ")
    add_bullet("Direct Institutional Buyer (Reliance Fresh / Local Retail Aggregator): Farm-gate quote = ₹2,420 / quintal with farm-gate pickup.", "Option B: ")
    add_body_p(
        "Under naive decision-making, the farmer would naturally transit 62 km to Koley Market chasing the ₹230/qtl headline premium. "
        "Figure 5.3 presents the exact cost decomposition calculated by KisanSathi AI."
    )
    
    # Embed Waterfall Chart
    add_figure("report_assets/fig_waterfall_headline_vs_net.png", "Figure 5.3: Decomposition of the Mandi Headline Price Trap: (a) Step-Down Price Waterfall with Grounded Support Pillars, and (b) Itemized Breakdown of Sunk Mandi Deductions", width_in=6.2)
    
    add_body_p(
        "As revealed by the waterfall analysis in Figure 5.3, transit freight deductions (-₹180.00/qtl), statutory APMC commission (-₹132.50/qtl at 5%), "
        "transit biological spoilage (-₹159.00/qtl at 6% decay), and volatility risk discount (-₹42.00/qtl) reduce the farmer's actual net take-home realization "
        "at Koley Market to only ₹2,136.50/quintal. In contrast, the direct buyer's farm-gate offer of ₹2,420.00/quintal incurs zero transport, zero commission, "
        "and zero transit spoilage, delivering an immediate cash gain of +₹283.50/quintal (+13.3% net income) directly into the farmer's pocket."
    )

    add_heading_1("5.5 Regional Field Simulation in West Bengal Farm Clusters")
    add_body_p(
        "Figure 5.4 illustrates the underlying physical and behavioral mechanics governing transit spoilage decay curves and the dynamic risk multiplier λ. "
        "As transit distance exceeds 50 km in ambient conditions, tomato decay escalates past 5%, rapidly eroding profit margins."
    )
    
    # Embed Risk and Spoilage Curves
    add_figure("report_assets/fig_risk_spoilage_curve.png", "Figure 5.4: Transit Physical Spoilage Decay and Dynamic Risk Multiplier Curves", width_in=6.2)
    
    add_body_p(
        "Table 3 summarizes field simulation results conducted across three major agricultural production clusters in West Bengal, evaluating potato, "
        "tomato, and onion marketing outcomes under KisanSathi AI optimization."
    )
    
    # Table 3: Field Simulation
    t3 = doc.add_table(rows=4, cols=6)
    t3.alignment = WD_TABLE_ALIGNMENT.CENTER
    t3_headers = ["Farm Cluster", "Crop & Batch", "Naive Destination", "Naive Net (₹)", "KisanSathi Optimum", "Net Realization Gain"]
    for j, h in enumerate(t3_headers):
        cell = t3.rows[0].cells[j]
        set_cell_background(cell, "1e293b")
        set_cell_margins(cell, 120, 120, 140, 140)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(h)
        r.font.name = 'Times New Roman'
        r.font.size = Pt(9.5)
        r.bold = True
        r.font.color.rgb = RGBColor(255, 255, 255)
        
    t3_data = [
        ["Singur (Hooghly)", "Tomato (25 qtl)", "Koley Market (₹2,650)", "₹53,412", "Direct Buyer (₹2,420)", "+₹7,088 (+13.3%)"],
        ["Memari (Burdwan)", "Potato (50 qtl)", "Koley Market (₹1,850)", "₹81,250", "Burdwan Cold Store", "+₹9,450 (+11.6%)"],
        ["Baruipur (24 Pgs)", "Onion (30 qtl)", "Dankuni Mandi (₹2,800)", "₹71,800", "Baruipur Mandi (Local)", "+₹8,200 (+11.4%)"]
    ]
    for i, row in enumerate(t3_data):
        for j, val in enumerate(row):
            cell = t3.rows[i+1].cells[j]
            bg_color = "f8fafc" if i % 2 == 0 else "ffffff"
            set_cell_background(cell, bg_color)
            set_cell_margins(cell, 100, 100, 120, 120)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if j in [3, 5] else WD_ALIGN_PARAGRAPH.LEFT
            r = p.add_run(val)
            r.font.name = 'Times New Roman'
            r.font.size = Pt(9.0)
            if j == 5:
                r.bold = True
                
    p_t3_cap = doc.add_paragraph()
    p_t3_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_t3_cap.paragraph_format.space_before = Pt(4)
    p_t3_cap.paragraph_format.space_after = Pt(12)
    p_t3_cap.add_run("Table 3: Simulated Field Net Realization Gains Across West Bengal Farming Clusters").bold = True

    doc.add_page_break()

    # =========================================================================
    # CHAPTER 6: CONCLUSION & FUTURE SCOPE
    # =========================================================================
    add_title("CHAPTER – 6", size=14, bold=True, space_before=12, space_after=2)
    add_title("CONCLUSION & FUTURE SCOPE", size=16, bold=True, space_before=2, space_after=16)
    
    add_heading_1("6.1 Summary of Technical Achievements")
    add_body_p(
        "This project successfully engineered and empirically validated KisanSathi AI, an intelligent agritech optimization system designed to liberate "
        "smallholder farmers from structural exploitation of intermediary cartels and the pervasive \"Mandi Headline Price Trap\". "
        "The primary engineering milestones accomplished in this 5th-semester project comprise:",
        bold_prefix="Key Accomplishments: "
    )
    add_bullet(
        "Formulation and implementation of an exact mathematical Net Realization objective function that factors in geodesic Haversine transit costs, "
        "statutory APMC commission fees, non-linear biological spoilage decay, and dynamic risk tolerance based on produce shelf-life and farmer liquidity constraints.",
        "1. Mathematical Modeling: "
    )
    add_bullet(
        "Design and training of a multi-crop hybrid price forecasting pipeline combining a deep PyTorch LSTM sequence network with Scikit-Learn's native "
        "Histogram Gradient Boosted Decision Trees on 2,400+ authentic Agmarknet records, achieving 2.55% validation MAPE on potato and 6.98% on tomato.",
        "2. Machine Learning Core: "
    )
    add_bullet(
        "Development of a real-time Reverse Auction Direct Buyer Gateway that enables institutional buyers to submit farm-gate bids with zero transport overhead, "
        "enabling direct market disintermediation.",
        "3. Market Linkage: "
    )
    add_bullet(
        "Creation of an accessible, passbook-style React frontend equipped with vernacular Indic Voice Text-to-Speech (Bengali, Hindi, English) and grounded RAG advisory, "
        "eliminating digital literacy barriers for marginal cultivators.",
        "4. Human-Centered Interface: "
    )

    add_heading_1("6.2 Operational and Computational Limitations")
    add_body_p(
        "While KisanSathi AI marks a substantial leap over existing agritech solutions, several operational limitations must be acknowledged:",
        bold_prefix="Acknowledged Limitations: "
    )
    add_bullet("The current routing engine relies on geodesic Haversine distance adjusted by a static regional tortuosity factor (1.25), which may underestimate transit times during seasonal monsoon waterlogging or rural road blockages.", "1. Geodesic vs Live Traffic Routing: ")
    add_bullet("Official Agmarknet records exhibit reporting delays (typically 12 to 24 hours behind physical trading), which can introduce transient lag into early-morning price predictions.", "2. Agmarknet Reporting Latency: ")
    add_bullet("The reverse auction system currently operates as an in-memory transactional simulator, requiring institutional banking integration for legally binding escrow settlement.", "3. Financial Settlement: ")

    add_heading_1("6.3 Future Research and Deployment Roadmap")
    add_body_p(
        "Building upon the foundational architecture developed during the 5th semester, the future research and deployment roadmap comprises:",
        bold_prefix="Future Roadmap: "
    )
    add_bullet("Integrating Sentinel-2 multispectral satellite imagery to estimate regional acreage sown and vegetative vigor (NDVI), providing macro-level harvest supply forecasting prior to mandi arrivals.", "1. Satellite Remote Sensing Integration: ")
    add_bullet("Developing a collaborative pooling algorithm allowing neighboring marginal farmers to co-hire transport vehicles, converting partial batches into full truckloads to halve per-quintal transit fees.", "2. Cooperative Logistics Aggregation: ")
    add_bullet("Integrating UPI 123PAY and Open Network for Digital Commerce (ONDC) agricultural protocols to execute instant, trustless escrow settlements directly into farmer bank accounts upon farm-gate delivery.", "3. ONDC & UPI Escrow Settlement: ")
    add_bullet("Packaging the React frontend into an offline-first Progressive Web App (PWA) with on-device SQLite caching for seamless operation in low-connectivity rural zones.", "4. Offline-First PWA Deployment: ")

    doc.add_page_break()

    # =========================================================================
    # REFERENCES / BIBLIOGRAPHY
    # =========================================================================
    add_title("REFERENCES / BIBLIOGRAPHY", size=16, bold=True, space_before=12, space_after=18)
    
    references = [
        "[1] R. Chand, \"Development policies and agricultural markets,\" Economic and Political Weekly, vol. 47, no. 52, pp. 53–63, 2012.",
        "[2] S. S. Acharya, \"Agricultural marketing and rural credit: Status, issues, and emerging trends,\" Indian Journal of Agricultural Economics, vol. 61, no. 3, pp. 385–402, 2006.",
        "[3] Reserve Bank of India, \"Report of the Internal Working Group to Review Agricultural Credit,\" Reserve Bank of India, Mumbai, Tech. Rep., 2019.",
        "[4] NITI Aayog, \"Evaluation of Agricultural Marketing Systems in India and the Role of APMCs,\" Government of India, New Delhi, Tech. Rep., 2020.",
        "[5] A. A. Reddy, \"Electronic National Agricultural Market (e-NAM): Review of performance and challenges,\" Current Science, vol. 114, no. 12, pp. 2448–2454, 2018.",
        "[6] E. Aggarwal, D. Narayanan, and S. Sengupta, \"Digital platforms in Indian agriculture: A field assessment of e-NAM implementation in Eastern India,\" Journal of Agrarian Studies, vol. 29, no. 2, pp. 112–134, 2021.",
        "[7] K. Narayanan, S. Rao, and R. Swaminathan, \"Supply chain disintermediation through B2B agritech platforms: The case of Ninjacart,\" Harvard Business Publishing, Case Study W20412, 2020.",
        "[8] S. Mukherjee, A. Ghosh, and B. Roy, \"Micro-entrepreneurship and digital agricultural extensions: A study of DeHaat centers in Bihar and West Bengal,\" Agricultural Systems Research, vol. 41, no. 4, pp. 289–305, 2022.",
        "[9] T. Sharma and P. Verma, \"Counterparty risk mitigation and working capital financing in agricultural trade: The Bijak network model,\" International Journal of Supply Chain Management, vol. 10, no. 1, pp. 45–59, 2021.",
        "[10] G. K. Jha, P. S. Suresh, and K. N. Singh, \"Time-series forecasting of agricultural commodity prices using ARIMA models: A case study of wholesale potato markets,\" Indian Journal of Agricultural Sciences, vol. 83, no. 5, pp. 512–517, 2013.",
        "[11] K. Darekar, A. Pokharkar, and S. Datarkar, \"Onion price forecasting in Lasalgaon APMC using seasonal ARIMA modeling,\" International Journal of Agricultural Economics, vol. 3, no. 2, pp. 24–31, 2018.",
        "[12] T. Chen and C. Guestrin, \"XGBoost: A scalable tree boosting system,\" in Proc. 22nd ACM SIGKDD International Conference on Knowledge Discovery and Data Mining (KDD '16), San Francisco, CA, USA, 2016, pp. 785–794.",
        "[13] G. Ke, Q. Meng, T. Finley, et al., \"LightGBM: A highly efficient gradient boosting decision tree,\" in Advances in Neural Information Processing Systems (NeurIPS 2017), Long Beach, CA, USA, vol. 30, 2017, pp. 3146–3154.",
        "[14] S. Hochreiter and J. Schmidhuber, \"Long short-term memory,\" Neural Computation, vol. 9, no. 8, pp. 1735–1780, 1997.",
        "[15] R. K. Paul, M. K. Ghosh, and H. S. Roy, \"Deep recurrent neural networks and LSTM architectures for daily agricultural price volatility forecasting in Indian wholesale markets,\" Computers and Electronics in Agriculture, vol. 198, p. 107085, 2022.",
        "[16] Directorate of Marketing & Inspection (DMI), \"Agmarknet Portal: National agricultural market arrivals and price bulletin,\" Ministry of Agriculture & Farmers Welfare, Government of India, 2026. [Online]. Available: https://agmarknet.gov.in",
        "[17] G. Box, G. Jenkins, G. Reinsel, and G. Ljung, \"Time Series Analysis: Forecasting and Control,\" 5th ed. Hoboken, NJ, USA: John Wiley & Sons, 2015.",
        "[18] A. Paszke, S. Gross, F. Massa, et al., \"PyTorch: An imperative style, high-performance deep learning library,\" in Advances in Neural Information Processing Systems (NeurIPS 2019), Vancouver, Canada, vol. 32, 2019, pp. 8024–8035.",
        "[19] F. Pedregosa, G. Varoquaux, A. Gramfort, et al., \"Scikit-learn: Machine learning in Python,\" Journal of Machine Learning Research, vol. 12, pp. 2825–2830, 2011.",
        "[20] C. Sinnott, \"Virtues of the Haversine,\" Sky and Telescope, vol. 68, no. 2, p. 159, 1984."
    ]
    
    for ref in references:
        p_ref = doc.add_paragraph()
        p_ref.paragraph_format.left_indent = Inches(0.4)
        p_ref.paragraph_format.first_line_indent = Inches(-0.4)
        p_ref.paragraph_format.space_after = Pt(4)
        p_ref.paragraph_format.line_spacing = 1.15
        r_ref = p_ref.add_run(ref)
        r_ref.font.name = 'Times New Roman'
        r_ref.font.size = Pt(10)

    # Save document
    output_filename = "KisanSathi_ProjectReport_5thSem.docx"
    try:
        doc.save(output_filename)
        print(f"Report successfully recompiled with native OMML equations to {output_filename}!")
    except PermissionError:
        fallback_filename = "KisanSathi_ProjectReport_5thSem_new.docx"
        doc.save(fallback_filename)
        print(f"Notice: '{output_filename}' is currently locked/open in Microsoft Word.")
        print(f"Report was successfully saved to '{fallback_filename}' instead. Close Word to overwrite the primary file.")

if __name__ == "__main__":
    create_report()
