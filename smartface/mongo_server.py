"""Reuse a configured MongoDB or manage a local server for just this project."""
from contextlib import contextmanager
import os
import socket
import subprocess
import time

from pymongo import MongoClient
from pymongo.errors import PyMongoError

from .portable import server_executable
from .storage import DATA, initialize

HOST = "127.0.0.1"
LOCATION = DATA / "mongo-source.txt"
DB_PATH = DATA / "mongodb"


def default_service_running():
    try:
        with socket.create_connection((HOST, 27017), timeout=1):
            return True
    except OSError:
        return False


def launch():
    executable = server_executable()
    DB_PATH.mkdir(exist_ok=True, parents=True)
    with socket.socket() as probe:
        probe.bind((HOST, 0))
        port = probe.getsockname()[1]
    args = [str(executable), "--dbpath", str(DB_PATH), "--port", str(port), "--bind_ip", HOST,
            "--wiredTigerCacheSizeGB", "0.25", "--logpath", str(DATA / "mongod.log"), "--logappend"]
    if os.name != "nt":
        args.append("--nounixsocket")
    print("Starting local MongoDB...")
    process = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return process, port


def wait_until_ready(process, port):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        code = process.poll()
        if code is not None:
            if code == 3221225781:
                raise RuntimeError("Install the Microsoft Visual C++ x64 Redistributable and retry.")
            raise RuntimeError(f"MongoDB stopped (code {code}). Close any other copy and check data/mongod.log.")
        try:
            with socket.create_connection((HOST, port), timeout=0.3):
                return
        except OSError:
            time.sleep(0.15)
    raise RuntimeError("MongoDB took too long to start. Check data/mongod.log.")


def stop_owned_server(process, client):
    if process.poll() is not None:
        return
    if client is not None:
        try:
            if client.admin.command("serverStatus")["pid"] == process.pid:
                client.admin.command({"shutdown": 1, "timeoutSecs": 1})
        except PyMongoError:
            # A graceful shutdown usually closes the connection before replying.
            pass
    try:
        process.wait(timeout=8)
    except subprocess.TimeoutExpired:
        if os.name != "nt":
            process.terminate()
            process.wait(timeout=5)
        else:
            print("MongoDB is still closing. Check data/mongod.log before restarting.")


@contextmanager
def connected_database():
    DATA.mkdir(exist_ok=True)
    uri = os.getenv("MONGODB_URI", "").strip()
    name = os.getenv("MONGODB_DB", "").strip() or "smartface"
    source = LOCATION.read_text(encoding="utf-8").strip() if LOCATION.exists() else ""
    project_data = source == "project" or (DB_PATH / "WiredTiger").exists()
    client = process = None
    try:
        if uri:
            print("Connecting to your configured MongoDB server...")
            client = MongoClient(uri, serverSelectionTimeoutMS=10000)
        elif not project_data and (source == "existing" or default_service_running()):
            print("Using MongoDB on 127.0.0.1:27017.")
            client = MongoClient("mongodb://127.0.0.1:27017", serverSelectionTimeoutMS=8000)
        else:
            process, port = launch()
            wait_until_ready(process, port)
            address = f"mongodb://{HOST}:{port}"
            client = MongoClient(address, directConnection=True, serverSelectionTimeoutMS=5000)
            if client.admin.command("serverStatus")["pid"] != process.pid:
                raise RuntimeError("Unexpected MongoDB process. Restart SmartFace.")
            print("Local MongoDB for Compass:", address)

        client.admin.command("ping")
        database = client[name]
        initialize(database)
        if not uri and not source:
            LOCATION.write_text("project\n" if process else "existing\n", encoding="utf-8")
        yield database
    finally:
        if process is not None:
            stop_owned_server(process, client)
        if client is not None:
            client.close()
