"""Start SmartFace with RUN.bat or python app.py."""
import argparse
from datetime import datetime
import os
import signal
import socket
import sys
import webbrowser

from flask import Flask, request
from pymongo.errors import DuplicateKeyError, PyMongoError
from waitress import create_server
from werkzeug.exceptions import HTTPException

from smartface.attendance import attendance
from smartface.auth import auth
from smartface.mongo_server import connected_database
from smartface.storage import ROOT, today
from smartface.students import students


def create_app(database):
    app = Flask(__name__, static_folder=str(ROOT / "public"), static_url_path="")
    app.config.update(MAX_CONTENT_LENGTH=12 * 1024 * 1024, TRUSTED_HOSTS=["127.0.0.1", "localhost", "[::1]"])
    app.extensions["smartface_db"] = database
    app.extensions["sessions"] = {}
    app.register_blueprint(auth)
    app.register_blueprint(students)
    app.register_blueprint(attendance)

    @app.get("/")
    def home():
        return app.send_static_file("index.html")

    @app.get("/api/health")
    def health():
        database.command("ping")
        return {"ok": True, "service": "SmartFace", "backend": "Python Flask",
                "engine": "MongoDB", "database": database.name,
                "date": today(), "time": datetime.now().strftime("%H:%M:%S")}

    @app.after_request
    def headers(response):
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(HTTPException)
    def input_error(error):
        return {"ok": False, "message": error.description}, error.code

    @app.errorhandler(DuplicateKeyError)
    def duplicate(error):
        return {"ok": False, "message": "A record with this unique value already exists."}, 409

    @app.errorhandler(PyMongoError)
    def database_error(error):
        return {"ok": False, "message": "MongoDB is unavailable. Please check the server."}, 503

    return app


def serve(app, open_browser):
    # Reserve the port once. If 3000 is busy, ask Windows for a free port.
    with socket.socket() as sock:
        if os.name != "nt":
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", int(os.getenv("PORT") or 3000)))
        except OSError:
            if os.getenv("PORT"):
                raise
            sock.bind(("127.0.0.1", 0))
        sock.listen(128)
        url = f"http://127.0.0.1:{sock.getsockname()[1]}/"
        server = create_server(app, sockets=[sock], threads=6, asyncore_loop_timeout=0.5)
        print("\n  SmartFace | Python Flask + MongoDB")
        print("  Open", url, flush=True)
        print("  Keep this window open. Press Ctrl+C to stop.\n", flush=True)
        try:
            if open_browser:
                try:
                    webbrowser.open(url)
                except (OSError, webbrowser.Error):
                    print("Open the address above in Chrome or Edge.")
            server.run()
        finally:
            server.close()


def stop(signum, frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="SmartFace attendance system")
    parser.add_argument("--open", action="store_true", help="Open the app in your browser")
    options = parser.parse_args()
    signal.signal(signal.SIGTERM, stop)
    try:
        with connected_database() as database:
            serve(create_app(database), options.open)
    except KeyboardInterrupt:
        pass
    except PyMongoError as error:
        print(f"MongoDB error ({type(error).__name__}). Check the MongoDB service, permissions and connection settings.")
        sys.exit(1)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"SmartFace could not start. {error}")
        sys.exit(1)
