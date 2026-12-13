import base64
import json
import mimetypes
import os
import re
import shutil
import socket
import threading
import uuid
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
CLOTHES_DIR = PUBLIC_DIR / "clothes"
DATA_DIR = BASE_DIR / "data"
DATA_FILE = DATA_DIR / "wardrobe.json"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
DATA_LOCK = threading.Lock()

DEFAULT_PORT = int(os.environ.get("PORT", "8000"))


def ensure_dirs():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CLOTHES_DIR.mkdir(parents=True, exist_ok=True)
    for folder in ("0-3", "3-6", "6-12", "12-18", "18-24"):
        (CLOTHES_DIR / folder).mkdir(parents=True, exist_ok=True)


def sanitize_filename(name: str) -> str:
    stem = Path(name).stem
    ext = Path(name).suffix.lower()
    if ext not in IMAGE_EXTENSIONS:
        ext = ".jpeg"
    safe_stem = re.sub(r"[^a-zA-Z0-9._-]+", "-", stem).strip("-") or "outfit"
    return f"{safe_stem}{ext}"


def sanitize_age_group(age: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", (age or "0-3").strip()).strip("-")
    return cleaned or "0-3"


def load_items_unlocked() -> list[dict]:
    if not DATA_FILE.exists():
        return []
    try:
        with DATA_FILE.open("r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def save_items_unlocked(items: list[dict]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp_file = DATA_FILE.with_suffix(".tmp")
    with tmp_file.open("w", encoding="utf-8") as f:
        json.dump(items, f, indent=2, ensure_ascii=False)
    tmp_file.replace(DATA_FILE)


def sync_clothes_folder() -> list[dict]:
    """Scan public/clothes/ and register any new image files into wardrobe.json."""
    with DATA_LOCK:
        items = load_items_unlocked()
        known_paths = {item.get("image", "") for item in items}
        changed = False

        # Sort folders so 0-3, 3-6, 6-12 appear in logical order
        def folder_sort_key(p: Path):
            parts = p.name.split("-")
            try:
                return (0, int(parts[0]), p.name)
            except ValueError:
                return (1, 0, p.name)

        counters: dict[str, int] = {}
        for item in items:
            ag = item.get("ageGroup", "0-3")
            counters[ag] = counters.get(ag, 0) + 1

        if CLOTHES_DIR.exists():
            subfolders = sorted([d for d in CLOTHES_DIR.iterdir() if d.is_dir()], key=folder_sort_key)
            for folder in subfolders:
                age_group = folder.name
                files = sorted(
                    [f for f in folder.iterdir() if f.is_file() and f.suffix.lower() in IMAGE_EXTENSIONS],
                    key=lambda p: p.name.lower(),
                )
                for file_path in files:
                    rel_url = f"/clothes/{age_group}/{file_path.name}"
                    if rel_url not in known_paths:
                        counters[age_group] = counters.get(age_group, 0) + 1
                        num = counters[age_group]
                        items.append(
                            {
                                "id": uuid.uuid4().hex[:10],
                                "name": f"{age_group}M Outfit #{num}",
                                "ageGroup": age_group,
                                "category": "Outfit",
                                "wearStyle": "Comfort Wear",
                                "color": "",
                                "season": "All Season",
                                "status": "In Wardrobe",
                                "favorite": False,
                                "notes": "",
                                "image": rel_url,
                                "createdAt": datetime.now().isoformat(timespec="seconds"),
                            }
                        )
                        known_paths.add(rel_url)
                        changed = True

        if changed or not DATA_FILE.exists():
            save_items_unlocked(items)
        return items


class WardrobeHandler(BaseHTTPRequestHandler):
    server_version = "BabyWardrobe/1.0"

    def log_message(self, format, *args):
        # Keep console output clean and concise
        pass

    def send_json(self, status: int, payload) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/items":
            items = sync_clothes_folder()
            self.send_json(200, {"items": items})
            return

        if path == "/api/health":
            self.send_json(200, {"ok": True})
            return

        # Serve static files from public/
        if path == "/":
            rel_path = "index.html"
        else:
            rel_path = path.lstrip("/")

        target = (PUBLIC_DIR / rel_path).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            self.send_error(404, "File not found")
            return

        mime_type, _ = mimetypes.guess_type(str(target))
        mime_type = mime_type or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(len(data)))
        if target.suffix.lower() in IMAGE_EXTENSIONS:
            self.send_header("Cache-Control", "public, max-age=86400")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        if path == "/api/sync":
            items = sync_clothes_folder()
            self.send_json(200, {"items": items})
            return

        if path == "/api/items":
            try:
                body = self.read_json_body()
            except (json.JSONDecodeError, UnicodeDecodeError):
                self.send_json(400, {"error": "Invalid JSON body"})
                return

            image_data = body.get("imageData", "")
            image_name = body.get("imageName", "outfit.jpeg")
            age_group = sanitize_age_group(body.get("ageGroup", "0-3"))

            if not image_data or "," not in image_data:
                self.send_json(400, {"error": "Please select a photo to upload."})
                return

            try:
                _, b64_payload = image_data.split(",", 1)
                image_bytes = base64.b64decode(b64_payload)
            except Exception:
                self.send_json(400, {"error": "Could not decode uploaded image."})
                return

            dest_dir = CLOTHES_DIR / age_group
            dest_dir.mkdir(parents=True, exist_ok=True)
            safe_name = sanitize_filename(image_name)
            dest_path = dest_dir / safe_name
            if dest_path.exists():
                stem = dest_path.stem
                ext = dest_path.suffix
                dest_path = dest_dir / f"{stem}-{uuid.uuid4().hex[:6]}{ext}"

            dest_path.write_bytes(image_bytes)
            rel_url = f"/clothes/{age_group}/{dest_path.name}"

            new_item = {
                "id": uuid.uuid4().hex[:10],
                "name": (body.get("name") or "").strip() or f"{age_group}M Outfit",
                "ageGroup": age_group,
                "category": (body.get("category") or "Outfit").strip(),
                "wearStyle": (body.get("wearStyle") or "Comfort Wear").strip(),
                "color": (body.get("color") or "").strip(),
                "season": (body.get("season") or "All Season").strip(),
                "status": (body.get("status") or "In Wardrobe").strip(),
                "favorite": bool(body.get("favorite", False)),
                "notes": (body.get("notes") or "").strip(),
                "image": rel_url,
                "createdAt": datetime.now().isoformat(timespec="seconds"),
            }

            with DATA_LOCK:
                items = load_items_unlocked()
                items.insert(0, new_item)
                save_items_unlocked(items)

            self.send_json(201, {"item": new_item})
            return

        self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if not path.startswith("/api/items/"):
            self.send_json(404, {"error": "Not found"})
            return

        item_id = path.split("/api/items/", 1)[1].strip("/")
        try:
            body = self.read_json_body()
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json(400, {"error": "Invalid JSON body"})
            return

        with DATA_LOCK:
            items = load_items_unlocked()
            target_item = next((it for it in items if it.get("id") == item_id), None)
            if not target_item:
                self.send_json(404, {"error": "Item not found"})
                return

            new_age = body.get("ageGroup")
            if new_age is not None:
                clean_age = sanitize_age_group(new_age)
                old_age = target_item.get("ageGroup")
                if clean_age != old_age and target_item.get("image", "").startswith("/clothes/"):
                    old_rel = target_item["image"].lstrip("/")
                    old_file = (PUBLIC_DIR / old_rel).resolve()
                    if old_file.is_file():
                        new_dir = CLOTHES_DIR / clean_age
                        new_dir.mkdir(parents=True, exist_ok=True)
                        new_file = new_dir / old_file.name
                        if new_file.exists():
                            new_file = new_dir / f"{old_file.stem}-{uuid.uuid4().hex[:6]}{old_file.suffix}"
                        shutil.move(str(old_file), str(new_file))
                        target_item["image"] = f"/clothes/{clean_age}/{new_file.name}"
                target_item["ageGroup"] = clean_age

            for field in ("name", "category", "wearStyle", "color", "season", "status", "notes"):
                if field in body and body[field] is not None:
                    target_item[field] = str(body[field]).strip()

            if "favorite" in body:
                target_item["favorite"] = bool(body["favorite"])

            image_data = body.get("imageData")
            if image_data and "," in image_data and target_item.get("image", "").startswith("/clothes/"):
                try:
                    _, b64_payload = image_data.split(",", 1)
                    image_bytes = base64.b64decode(b64_payload)
                    img_path = (PUBLIC_DIR / target_item["image"].lstrip("/")).resolve()
                    if str(img_path).startswith(str(CLOTHES_DIR.resolve())):
                        img_path.write_bytes(image_bytes)
                        target_item["updatedAt"] = datetime.now().isoformat(timespec="seconds")
                except Exception:
                    self.send_json(400, {"error": "Could not save rotated image."})
                    return

            save_items_unlocked(items)

        self.send_json(200, {"item": target_item})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if not path.startswith("/api/items/"):
            self.send_json(404, {"error": "Not found"})
            return

        item_id = path.split("/api/items/", 1)[1].strip("/")
        with DATA_LOCK:
            items = load_items_unlocked()
            target_item = next((it for it in items if it.get("id") == item_id), None)
            if not target_item:
                self.send_json(404, {"error": "Item not found"})
                return

            items = [it for it in items if it.get("id") != item_id]
            save_items_unlocked(items)

            img_url = target_item.get("image", "")
            if img_url.startswith("/clothes/"):
                img_path = (PUBLIC_DIR / img_url.lstrip("/")).resolve()
                if str(img_path).startswith(str(CLOTHES_DIR.resolve())) and img_path.is_file():
                    img_path.unlink(missing_ok=True)

        self.send_json(200, {"deleted": item_id})


class IPv6ThreadingHTTPServer(ThreadingHTTPServer):
    address_family = socket.AF_INET6


def main():
    ensure_dirs()
    items = sync_clothes_folder()
    servers = []

    ipv4_server = ThreadingHTTPServer(("127.0.0.1", DEFAULT_PORT), WardrobeHandler)
    servers.append(ipv4_server)

    try:
        ipv6_server = IPv6ThreadingHTTPServer(("::1", DEFAULT_PORT), WardrobeHandler)
        servers.append(ipv6_server)
        t6 = threading.Thread(target=ipv6_server.serve_forever, daemon=True)
        t6.start()
    except OSError:
        # IPv6 loopback may be disabled on some systems; IPv4 still serves
        pass

    print(f"Baby Wardrobe running at http://localhost:{DEFAULT_PORT} ({len(items)} items loaded)")
    try:
        ipv4_server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Baby Wardrobe server...")
        for srv in servers:
            srv.server_close()


if __name__ == "__main__":
    main()
