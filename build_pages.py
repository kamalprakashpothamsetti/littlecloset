import shutil
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_FILE = BASE_DIR / "data" / "wardrobe.json"
DOCS_DIR = BASE_DIR / "docs"


def build():
    if DOCS_DIR.exists():
        shutil.rmtree(DOCS_DIR)
    shutil.copytree(PUBLIC_DIR, DOCS_DIR)

    docs_data = DOCS_DIR / "data"
    docs_data.mkdir(parents=True, exist_ok=True)
    if DATA_FILE.exists():
        shutil.copy2(DATA_FILE, docs_data / "wardrobe.json")

    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")
    print(f"Built GitHub Pages bundle in {DOCS_DIR}")


if __name__ == "__main__":
    build()
