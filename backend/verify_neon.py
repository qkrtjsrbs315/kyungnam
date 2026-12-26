"""Real HTTP/Neon smoke test. Creates only tagged fixtures and removes them.

Run after npm run build. --start-app starts/stops both local servers for this test.
Use --env-file .env.neon-check to test an isolated Neon branch first.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import time
from uuid import uuid4

import httpx
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--env-file")
parser.add_argument("--start-app", action="store_true")
parser.add_argument("--api-url", default="http://127.0.0.1:8000")
parser.add_argument("--web-url", default="http://localhost:3000")
args = parser.parse_args()
if args.env_file:
    os.environ.update({k: v for k, v in dotenv_values(ROOT / args.env_file).items() if v is not None})

from sqlalchemy import delete, select
from botocore.exceptions import ClientError
from app.auth import hash_password
from app.database import Base, SessionLocal, engine
from app.config import settings
from app.models import Product, User
from app import storage

API = args.api_url.rstrip("/")
WEB = args.web_url.rstrip("/")
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1sAAAAASUVORK5CYII=")


def fingerprint():
    with engine.connect() as conn:
        data = {t.name: [dict(r) for r in conn.execute(select(t).order_by(t.c.id)).mappings()]
                for t in Base.metadata.sorted_tables}
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()


def missing(key):
    try:
        storage.client().head_object(Bucket=settings.product_images_bucket, Key=key)
    except ClientError as e:
        assert e.response["ResponseMetadata"]["HTTPStatusCode"] == 404
    else:
        raise AssertionError("Deleted image still exists")


def run():
    assert engine.dialect.name == "postgresql", "Test requires live Neon Postgres"
    assert storage.enabled(), "Test requires live Neon Object Storage"
    processes, logs = [], []
    product_id, user_id = None, None
    keys = []
    baseline = None
    try:
        if args.start_app:
            log_dir = ROOT / ".logs"
            log_dir.mkdir(exist_ok=True)
            for name, command, cwd in [
                ("api", [os.sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"], ROOT / "backend"),
                ("web", ["node", "node_modules/next/dist/bin/next", "start"], ROOT / "frontend"),
            ]:
                log = (log_dir / f"neon-check-{name}.log").open("w", encoding="utf-8")
                logs.append(log)
                processes.append(subprocess.Popen(command, cwd=cwd, stdout=log, stderr=log,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0))
        with httpx.Client(timeout=45, follow_redirects=True, trust_env=False) as http:
            for attempt in range(60):
                if any(p.poll() is not None for p in processes):
                    raise RuntimeError("App process exited; inspect .logs/neon-check-*.log")
                try:
                    if http.get(API + "/").status_code == 200 and http.get(WEB + "/login").status_code == 200:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(1)
            else:
                raise RuntimeError("App did not become ready")
            baseline = fingerprint()
            assert http.get(WEB + "/products").status_code == 200
            assert http.get(WEB + "/stats").status_code == 200
            print("PASS: running Next.js /login, /products, /stats return HTTP 200", flush=True)
            assert http.post(API + "/products", json={"category": "goods", "name": "unauthorized"}).status_code == 401
            cors = http.options(API + "/products", headers={"Origin": WEB, "Access-Control-Request-Method": "POST"})
            assert cors.headers.get("access-control-allow-origin") == WEB
            username, password = "neon-check-" + uuid4().hex, secrets.token_urlsafe(24)
            with SessionLocal() as db:
                user = User(username=username, password_hash=hash_password(password))
                db.add(user)
                db.commit()
                user_id = user.id
            login = http.post(API + "/auth/login", json={"username": username, "password": password})
            assert login.status_code == 200, f"Login failed: HTTP {login.status_code}"
            headers = {"Authorization": "Bearer " + login.json()["token"]}
            response = http.post(API + "/products", headers=headers, json={
                "category": "goods", "name": username, "initial_stocks": {"M": 20}, "low_stock_threshold": 0,
            })
            assert response.status_code == 201, f"Create failed: HTTP {response.status_code}"
            product_id = response.json()["id"]
            variant_id = next(v["id"] for v in response.json()["variants"] if v["size"] == "M")
            for kind, qty in [("in", 4), ("out", 3), ("return", 2)]:
                result = http.post(API + "/movements", headers=headers, json={"type": kind, "qty": qty, "variant_id": variant_id})
                assert result.status_code == 201, f"Movement failed: HTTP {result.status_code}"
            product = http.get(f"{API}/products/{product_id}", headers=headers).json()
            assert next(v["stock"] for v in product["variants"] if v["id"] == variant_id) == 23
            stats = http.get(API + "/stats/outbound?period=monthly", headers=headers)
            assert stats.status_code == 200
            assert sum(r["qty"] for r in stats.json() if r["product_id"] == product_id) == 3
            print("PASS: HTTP login -> Postgres product -> in/out/return -> stock 23 -> outbound stats 3", flush=True)
            for image in [PNG, PNG + b"replacement"]:
                upload = http.post(f"{API}/products/{product_id}/image", headers=headers, files={"file": ("test.png", image, "image/png")})
                assert upload.status_code == 200, f"Upload failed: HTTP {upload.status_code}"
                with SessionLocal() as db:
                    product = db.get(Product, product_id)
                    assert product.image_object_key and product.image_data is None
                    keys.append(product.image_object_key)
                downloaded = http.get(f"{API}/products/{product_id}/image")
                assert downloaded.status_code == 200 and downloaded.content == image
                # A signed redirect must come from the configured Neon endpoint.
                assert str(downloaded.url).startswith(settings.aws_endpoint_url_s3.rstrip("/") + "/")
            missing(keys[0])
            print("PASS: image upload -> private Neon bucket -> Postgres key -> signed download (bytes match); replacement cleans old object", flush=True)
            assert http.delete(f"{API}/products/{product_id}/image", headers=headers).status_code == 204
            missing(keys[-1])
            assert http.get(f"{API}/products/{product_id}/image").status_code == 404
            assert http.delete(f"{API}/products/{product_id}", headers=headers).status_code == 204
            print("PASS: image deletion removes the Neon object; product fixture deleted", flush=True)
    finally:
        with SessionLocal() as db:
            if product_id:
                product = db.get(Product, product_id)
                if product:
                    db.delete(product)
            if user_id:
                db.execute(delete(User).where(User.id == user_id))
            db.commit()
        for key in keys:
            storage.delete_image(key)
        for process in processes:
            process.terminate()
        for process in processes:
            process.wait(timeout=15)
        for log in logs:
            log.close()
        if baseline is not None:
            assert fingerprint() == baseline, "Existing rows changed during the test"
            print("PASS: fixtures removed; all pre-existing database rows unchanged", flush=True)


if __name__ == "__main__":
    run()
