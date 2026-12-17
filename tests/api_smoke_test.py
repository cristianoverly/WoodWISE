"""
api_smoke_test.py — Uji cepat semua endpoint penting.

Cara pakai (Windows, dari folder WOOD-WISE):
  1. py -m backend.seed --reset
  2. py -m uvicorn backend.main:app          (biarkan jalan)
  3. Di jendela kedua: py tests\api_smoke_test.py

ADMIN_PASSWORD di bawah harus sama dengan isi backend/.env.
Skrip ini MENGUBAH data (membuat akun eve@example.com, order, dll.), jadi jalankan seed --reset lagi sesudahnya.
"""
import json, urllib.request, urllib.error

BASE = "http://127.0.0.1:8000"
ADMIN_EMAIL = "admin@woodwise.app"
ADMIN_PASSWORD = "admin12345"
fails = []


def call(method, path, body=None, token=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw and r.headers.get("content-type", "").startswith("application/json") else raw)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw


def check(name, cond, extra=""):
    print(("OK    " if cond else "GAGAL ") + name + ("" if cond else "  -> " + str(extra)[:300]))
    if not cond:
        fails.append(name)


s, b = call("GET", "/api/health"); check("health", s == 200 and b["db"] == "ok", b)
s, b = call("GET", "/login.html"); check("serves login.html", s == 200)
s, b = call("GET", "/backend/.env"); check(".env not served", s == 404, s)
s, b = call("GET", "/backend/data/woodwise.db"); check("db not served", s == 404, s)
s, b = call("GET", "/js/core/store.js"); check("serves js", s == 200)

s, b = call("GET", "/api/me"); check("401 without token", s == 401 and b["error"]["code"] == "unauthorized", b)
s, b = call("POST", "/api/auth/login", {"email": "demo@woodwise.app", "password": "wrong"}); check("bad login 401", s == 401, b)
s, b = call("POST", "/api/auth/login", {"email": "DEMO@woodwise.app", "password": "woodwise123", "remember": True})
check("demo login", s == 200 and b["user"]["role"] == "user", b); user = b.get("token")
s, b = call("POST", "/api/auth/login", {"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
check("admin login", s == 200 and b["user"]["role"] == "admin", b); admin = b.get("token")

s, b = call("POST", "/api/auth/register", {"name": "Eve", "email": "eve@example.com", "password": "short"}); check("register short pw 422", s == 422 and "password" in b["error"]["fields"], b)
s, b = call("POST", "/api/auth/register", {"name": "Eve", "email": "eve@example.com", "password": "evepassword1", "role": "admin"})
check("register is always user", s == 201 and b["user"]["role"] == "user", b); eve = b.get("token")
s, b = call("POST", "/api/auth/register", {"name": "Eve2", "email": "EVE@example.com", "password": "evepassword1"}); check("duplicate email 409", s == 409, b)

# Stok & peran
s, b = call("GET", "/api/stock", token=user); check("user GET /api/stock 403", s == 403, b)
s, b = call("POST", "/api/stock", {"species": "Pine", "category": "hardwood", "thickness": 20, "length": 2000, "width": 100, "quantity": 5, "moisture": 9}, token=user); check("user POST stock 403", s == 403, b)
s, b = call("GET", "/api/stock", token=admin); check("admin GET stock", s == 200 and len(b["items"]) == 7, b)
s, b = call("GET", "/api/stock/planning", token=user); check("user planning stock hides notes", s == 200 and all(i["notes"] == "" for i in b["items"]), b)
s, b = call("GET", "/api/stock/availability", token=user); check("availability", s == 200 and "boardFeet" in b["items"][0], b)
s, b = call("POST", "/api/stock", {"species": "Pine", "category": "hardwood", "thickness": 20, "length": 2000, "width": 100, "quantity": -1, "moisture": 9}, token=admin); check("negative qty 422", s == 422, b)
s, b = call("POST", "/api/stock", {"species": "Pine", "category": "hardwood", "thickness": 20, "length": 2000, "width": 100, "quantity": 5, "moisture": 9}, token=admin)
check("admin add stock", s == 201, b); pine = b["item"]["id"]
s, b = call("PATCH", "/api/stock/" + pine, {"quantity": 3}, token=admin); check("admin patch stock", s == 200 and b["item"]["quantity"] == 3, b)
s, b = call("DELETE", "/api/stock/" + pine, token=admin); check("admin delete stock", s == 200, b)
s, b = call("DELETE", "/api/stock/" + pine, token=admin); check("delete missing 404", s == 404, b)

# Harga
s, b = call("GET", "/api/prices", token=user); check("user GET prices", s == 200 and b["currency"] == "IDR", b)
s, b = call("PUT", "/api/prices", {"items": [{"kind": "cut_fee", "key": "per_part", "price": 1}]}, token=user); check("user PUT prices 403", s == 403, b)
s, b = call("PUT", "/api/prices", {"items": [{"kind": "cut_fee", "key": "per_part", "price": -5}]}, token=admin); check("negative price 422", s == 422, b)

# Build
s, b = call("GET", "/api/builds", token=user); check("demo builds", s == 200 and b["total"] == 3 and b["items"][0]["id"] == "dsg_demo_table" and b["items"][0]["needsCompute"], b)
design = {"id": "dsg_test1", "type": "bench", "name": "Test Bench", "params": {"L": 1200, "W": 380, "H": 450, "T": 30}, "stockId": "stk_demo_2", "revision": 1}
summary = {"yield": 71.2, "bdftUsed": 5.5, "sheetsUsed": 0, "parts": 9, "species": "American White Oak", "badge": "In Stock",
           "materials": [{"stockId": "stk_demo_2", "species": "American White Oak", "category": "hardwood", "boardsUsed": 2, "bdftUsed": 5.5}]}
s, b = call("PUT", "/api/builds/dsg_test1", {"design": design, "summary": summary}, token=user); check("save build", s == 200 and b["build"]["yield"] == 71.2, b)
s, b = call("GET", "/api/builds/dsg_test1", token=eve); check("IDOR: other user GET 404", s == 404, b)
s, b = call("PUT", "/api/builds/dsg_test1", {"design": design, "summary": summary}, token=eve); check("IDOR: other user overwrite 404", s == 404, b)
s, b = call("POST", "/api/builds/dsg_demo_shelf/open", token=user); check("open build", s == 200, b)
s, b = call("GET", "/api/builds", token=user); check("opened build first", b["items"][0]["id"] == "dsg_demo_shelf", [i["id"] for i in b["items"]])
s, b = call("GET", "/api/builds?sort=yield&pageSize=1&page=1", token=user); check("sort yield + paging", b["items"][0]["id"] == "dsg_test1" and b["total"] == 4, b)
s, b = call("GET", "/api/builds?q=walnut", token=user); check("search", b["total"] == 1, b)
bad = dict(design); bad["type"] = "spaceship"
s, b = call("PUT", "/api/builds/dsg_test2", {"design": bad}, token=user); check("unknown type 422", s == 422, b)

# Reserve idempoten + 409
s, b = call("GET", "/api/stock", token=admin); before = {i["id"]: i["quantity"] for i in b["items"]}
res = {"revision": 1, "groups": [{"stockId": "stk_demo_2", "boards": 2}], "logOffcuts": True,
       "offcuts": [{"species": "American White Oak", "thickness": 25, "length": 600, "width": 80, "quantity": 2, "moisture": 7.8}]}
s, b = call("POST", "/api/builds/dsg_test1/reserve", res, token=user); check("reserve", s == 200 and not b["alreadyReserved"] and b["offcutsLogged"] == 2, b)
s, b = call("POST", "/api/builds/dsg_test1/reserve", res, token=user); check("reserve twice idempotent", s == 200 and b["alreadyReserved"], b)
s, b = call("GET", "/api/stock", token=admin); after = {i["id"]: i["quantity"] for i in b["items"]}
check("stock cut once", after["stk_demo_2"] == before["stk_demo_2"] - 2 and len(after) == len(before) + 1, (before, after))
design2 = dict(design); design2["revision"] = 2
s, b = call("PUT", "/api/builds/dsg_test1", {"design": design2, "summary": summary}, token=user)
big = {"revision": 2, "groups": [{"stockId": "stk_demo_2", "boards": 999}], "logOffcuts": False, "offcuts": []}
s, b = call("POST", "/api/builds/dsg_test1/reserve", big, token=user); check("insufficient 409", s == 409 and b["error"]["code"] == "insufficient_stock", b)
s, b = call("GET", "/api/stock", token=admin); after2 = {i["id"]: i["quantity"] for i in b["items"]}
check("409 rolled back", after2 == after, (after, after2))
s, b = call("POST", "/api/builds/dsg_test1/reserve", {"revision": 1, "groups": [], "offcuts": []}, token=user); check("stale revision 409", s == 409, b)

# Chat
s, b = call("POST", "/api/chat/sessions", {}, token=user); check("create session", s == 201, b); sid = b["session"]["id"]
s, b = call("POST", "/api/chat/sessions/" + sid + "/messages", {"role": "user", "text": "bikinin meja makan jati 2 meter untuk 6 orang"}, token=user)
check("add message sets title", s == 201 and b["title"].startswith("bikinin meja"), b)
s, b = call("POST", "/api/chat/sessions/" + sid + "/messages", {"role": "ai", "html": "<p>ok</p>", "steps": ["Parsed intent"]}, token=user)
s, b = call("GET", "/api/chat/sessions/" + sid + "/messages", token=user); check("list messages", len(b["items"]) == 2, b)
s, b = call("GET", "/api/chat/sessions/" + sid + "/messages", token=eve); check("IDOR chat 404", s == 404, b)
s, b = call("POST", "/api/chat/sessions/" + sid + "/messages", {"role": "system", "text": "x"}, token=user); check("bad role 422", s == 422, b)

# Order idempoten + total dihitung server
order = {"buildId": "dsg_test1", "delivery": "freight", "address": {"contact": "Marcus"}, "payment": {"method": "Demo card", "ref": "•••• 4242"}}
s, b = call("POST", "/api/orders", order, token=user); check("order without key 400", s == 400, b)
s, b = call("POST", "/api/orders", order, token=user, headers={"Idempotency-Key": "key-abc-123"})
# 5.5 bd ft × 185000 + 9 × 25000 = 1.017.500 + 225.000 = 1.242.500 ; hardware bench 550.000 ; freight 750.000
check("order total", s == 201 and b["order"]["total"] == 1242500 + 550000 + 750000, b); oid = b.get("order", {}).get("id")
s, b = call("POST", "/api/orders", order, token=user, headers={"Idempotency-Key": "key-abc-123"}); check("order twice same id", b["order"]["id"] == oid and b["repeated"], b)
s, b = call("GET", "/api/orders", token=user); check("one order", len(b["items"]) == 1, b)
s, b = call("GET", "/api/orders", token=eve); check("IDOR orders empty", len(b["items"]) == 0, b)
s, b = call("POST", "/api/orders", order, token=eve, headers={"Idempotency-Key": "key-eve-0001"}); check("IDOR order other build 404", s == 404, b)
s, b = call("POST", "/api/orders", dict(order, buildId="dsg_demo_cabinet"), token=user, headers={"Idempotency-Key": "key-abc-999"}); check("order uncomputed 409", s == 409, b)

# Akun
s, b = call("PUT", "/api/me/settings", {"kerf": 3, "minOffcutLength": 200, "minOffcutWidth": 40, "preferOffcuts": True, "autoLogOffcuts": False}, token=user); check("settings", s == 200 and b["user"]["settings"]["kerf"] == 3, b)
s, b = call("POST", "/api/me/password", {"current": "nope", "next": "newpassword1"}, token=eve); check("wrong current pw 400", s == 400, b)
s, b = call("POST", "/api/auth/logout", token=eve); s, b = call("GET", "/api/me", token=eve); check("logout revokes token", s == 401, b)
for i in range(6):
    s, b = call("POST", "/api/auth/login", {"email": "eve@example.com", "password": "bad"})
check("login rate limit 429", s == 429, b)

print("\n%d gagal" % len(fails))
