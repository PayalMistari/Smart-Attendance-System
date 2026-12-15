"""Prepare a portable copy of MongoDB Community for a Windows x64 demo."""
from hashlib import sha256
import os
from pathlib import Path
import platform
import shutil
from urllib.request import Request, urlopen
import zlib

from .storage import ROOT

URL = "https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.40.zip"
FOLDER = ROOT / "runtime" / "mongodb-8.0.40"
BINARY = FOLDER / "mongod.exe"
# Hash of the first 30,054,868 bytes of the official archive. The full archive's
# published hash is 24f564e8287ffde78bf7504452ca077f81e3f9f80412fac52b278691da9b2720.
LENGTH = 30054868
PREFIX_HASH = "8ae1497bb8ff8279a49fa2e81431a287e63008ee4fa076859367308009b84b52"
SERVER_HASH = "5dbbe39532f8b6d7b97159b918c283ab0ddb86f09a2c836b10bab2b01fff7da0"
# This release stores all required files before the large debug symbols.
# Each entry contains its name, compressed offset, compressed size and file size.
FILES = (
    ("LICENSE-Community.txt", 153, 10425, 30608),
    ("MPL-2", 10649, 5309, 16726),
    ("README", 16030, 995, 2094),
    ("THIRD-PARTY-NOTICES", 17110, 19629, 146330),
    ("mongod.exe", 37744, 30017124, 77988864),
)


def download():
    print("Downloading MongoDB Community Server from fastdl.mongodb.org (about 30 MB)...")
    request = Request(URL, headers={"Range": f"bytes=0-{LENGTH - 1}", "Accept-Encoding": "identity"})
    data = bytearray()
    with urlopen(request, timeout=90) as response:
        while len(data) < LENGTH:
            chunk = response.read(min(1024 * 1024, LENGTH - len(data)))
            if not chunk:
                break
            data.extend(chunk)
            print(f"\r  Downloaded {100 * len(data) // LENGTH}%", end="", flush=True)
    print()
    if len(data) != LENGTH or sha256(data).hexdigest() != PREFIX_HASH:
        raise RuntimeError("Incomplete or unverified MongoDB download. Check the connection and try again.")
    FOLDER.mkdir(exist_ok=True, parents=True)
    for name, start, length, expected in FILES:
        content = zlib.decompress(memoryview(data)[start:start + length], -zlib.MAX_WBITS)
        if len(content) != expected or (name == BINARY.name and sha256(content).hexdigest() != SERVER_HASH):
            raise RuntimeError("MongoDB file verification failed.")
        temporary = FOLDER / (name + f".{os.getpid()}.tmp")
        temporary.write_bytes(content)
        temporary.replace(FOLDER / name)
    print("MongoDB download verified.")
    return BINARY


def server_executable():
    if os.name == "nt" and BINARY.is_file() and sha256(BINARY.read_bytes()).hexdigest() == SERVER_HASH:
        return BINARY
    installed = shutil.which("mongod")
    if installed:
        return Path(installed)
    if os.name == "nt":
        programs = Path(os.getenv("ProgramW6432") or os.getenv("ProgramFiles", r"C:\Program Files"))
        locations = (programs / "MongoDB" / "Server").glob("*/bin/mongod.exe")
        versions = [p for p in locations if p.parents[1].name.replace(".", "").isdigit()]
        if versions:
            return max(versions, key=lambda p: tuple(map(int, p.parents[1].name.split("."))))
        if platform.machine().lower() in ("amd64", "x86_64"):
            return download()
    raise RuntimeError("Start MongoDB locally, put mongod on PATH, or set MONGODB_URI.")
