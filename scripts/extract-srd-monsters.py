"""The stat blocks of the System Reference Document 5.1 (Creative Commons Attribution 4.0) -> extracted/monsters.txt.

The words come from pdftotext in reading order. The fonts come from pypdf: stat blocks are set in Calibri, the text about a monster in
Cambria (left out here), and the name of a trait or action in bold italic, which is kept as ***Name.*** the way Markdown prints it.

    python scripts/extract-srd-monsters.py
"""
import re
import subprocess
import tempfile
from pathlib import Path

import pypdf

SOURCE = Path(__file__).resolve().parent.parent / "third_party" / "wotc" / "srd" / "5.1"
PDF, OUT = SOURCE / "SRD_CC_v5.1.pdf", SOURCE / "extracted" / "monsters.txt"
HEAD = re.compile(r"(?:Tiny|Small|Medium|Large|Huge|Gargantuan) .*")
NAME = re.compile(r"([A-Z][\w']*(?: (?:of |the |a |or )?[A-Z][\w']*)*(?: \([^)]*\))?)\. ")
TITLE = {"Elf, Drow": "Drow", "Gnome, Deep (Svirfneblin)": "Deep Gnome (Svirfneblin)"}
AFTER = {"Sea Hag": "Color Damage Resistance", "Ogre Zombie": "Some special abilities", "Swarm of Ravens": "Different kinds of insects", "Giant Rat": "Some giant rats"}
PLAIN = {("Basilisk", "Petrifying Gaze"), ("Clay Golem", "Acid Absorption"), ("Flesh Golem", "Lightning Absorption"), ("Iron Golem", "Fire Absorption"),
         ("Purple Worm", "Tunneler"), ("Shambling Mound", "Lightning Absorption"), ("Shield Guardian", "Spell Storing")}


def clean(text):
    for old, new in {"\u00a0": " ", "\u00ad": "-", "\u2019": "'", "\u2018": "'", "\u201c": '"', "\u201d": '"', "\u2212": "-", "\u2013": "-", "\u2010": "-", "\u2011": "-", "\x8a": ""}.items():
        text = text.replace(old, new)
    return re.sub(r"--+", "-", re.sub(r"\s+", " ", text)).strip()


def squeeze(text):
    return re.sub(r"[\s-]+", "", clean(text))


def fonts(page):
    """The page's letters by font, without spaces: the text around the stat blocks, their own, and the names of traits and actions."""
    about, own, names, last = "", "", [""], None

    def visit(text, _cm, _tm, font, _size):
        nonlocal about, own, last
        name = str((font or {}).get("/BaseFont", ""))
        if not text.strip():
            return
        if "Calibri" not in name:
            about += squeeze(text)
        else:
            own += squeeze(text)
        if "BoldItalic" in name and "Calibri" in name:
            if last != name:
                names.append("")
            names[-1] += squeeze(text)
        last = name

    page.extract_text(visitor_text=visit)
    return about, own, [n for run in names for n in re.findall(r".+?\.(?=[A-Z]|$)", run)]


reader = pypdf.PdfReader(PDF)
raw = Path(tempfile.gettempdir()) / "srd51-raw.txt"
subprocess.run(["pdftotext", "-raw", "-enc", "UTF-8", str(PDF), str(raw)], stderr=subprocess.DEVNULL)
pages = raw.read_bytes().decode("utf-8", "replace").replace("\r\n", "\n").replace("\r", " ").split("\f")

lines = []
for number, page in enumerate(reader.pages):
    if number < 253:
        continue
    about, own, names = fonts(page)
    printed = [l for l in map(clean, re.split("[\n\u2028]", pages[number])) if l and not re.fullmatch(r"System Reference Document 5\.1(?: \d+)?|\d+", l)]
    inside = True
    for line, following in zip(printed, printed[1:] + [""]):
        tight = squeeze(line)
        # a line whose words stand in both (a name, the end of a sentence) goes with the line before it, a monster's name with the one after
        inside = bool(HEAD.fullmatch(following)) or tight not in about or (tight in own and inside)
        if inside:
            lines.append([line, names])

blocks = []
starts = [k for k, (l, _) in enumerate(lines) if HEAD.fullmatch(l) and any(re.match(r"Armor Class \d", x[0]) for x in lines[k + 1:k + 3])]
for start, end in zip(starts, starts[1:] + [len(lines) + 1]):
    body, printed = lines[start - 1:end - 1], []
    for line, names in body:
        # a name can run over the end of its line: then its first part is what the line starts with
        tight = squeeze(line)
        whole = next((n for n in names if tight.startswith(n)), None)
        if whole:
            cut = next(c for c in range(1, len(line) + 1) if squeeze(line[:c]) == whole)
            line = f"***{line[:cut]}***{line[cut:]}"
            names.remove(whole)
        else:
            part = next((n for n in names if len(tight) > 12 and n.startswith(tight)), None)
            if part:
                line = f"***{line}"
                names[names.index(part)] = part[len(tight):]
                printed.append(line)
                continue
            if printed and printed[-1].startswith("***") and "***" not in printed[-1][3:]:
                rest = next(n for n in names if tight.startswith(n))
                cut = next(c for c in range(1, len(line) + 1) if squeeze(line[:c]) == rest)
                line = f"{line[:cut]}***{line[cut:]}"
        printed.append(line)
    title = TITLE.get(printed[0], printed[0])
    if title in AFTER:   # a table or a sidebar in the same letters follows the block
        printed = printed[:next(k for k, l in enumerate(printed) if l.startswith(AFTER[title]))]
    while not printed[-1].endswith("."):   # the heading of the next group: "Blue Dragon"
        printed.pop()
    legendary = printed.index("Legendary Actions") if "Legendary Actions" in printed else len(printed)
    for k, line in enumerate(printed):   # names the document prints bold, not bold italic
        name = NAME.match(line)
        if name and (k > legendary and (printed[k - 1].endswith(".") or k == legendary + 1) or (title, name[1]) in PLAIN):
            printed[k] = f"***{name[1]}.***{line[len(name[1]) + 1:]}"
    blocks.append("\n".join([title] + printed[1:]))
OUT.write_text("\n\n".join(blocks) + "\n", encoding="utf-8", newline="\n")
print(len(blocks), "stat blocks")
