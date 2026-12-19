"""Strip browser and timestamp metadata, then verify text and page destinations."""
from pathlib import Path
from pypdf import PdfReader, PdfWriter

pdf = Path(__file__).resolve().parents[1] / "docs" / "handbook.pdf"
writer = PdfWriter(clone_from=pdf)
writer.metadata = {"/Title": "Continuity Design System · 设计规格与实现手册",
                   "/Author": "Continuity Design System contributors"}
stage = pdf.with_suffix(".tmp")
writer.write(stage)
reader = PdfReader(stage)
assert len(reader.pages) == 20
for i, page in enumerate(reader.pages, 1):
    assert abs(page.mediabox.width - 595.28) < 1
    assert abs(page.mediabox.height - 841.89) < 1
    text = page.extract_text()
    assert "设计规格" in text and "\ufffd" not in text, i
    assert all(link.get_object()["/Dest"] in reader.named_destinations
               for link in page.get("/Annots", []))
    if i > 1:
        assert reader.get_destination_page_number(reader.named_destinations[f"/p{i}"]) == i - 1
stage.replace(pdf)
print(f"Verified {len(reader.pages)} A4 pages and {len(reader.named_destinations)} destinations")
