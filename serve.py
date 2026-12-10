"""Start de wereldbol: een kleine webserver op deze computer, en je browser opent vanzelf.

Gebruik: dubbelklik op start.bat (Windows) of draai `python serve.py`.
De server luistert alleen op deze computer (127.0.0.1), dus niemand anders kan erbij.
"""
import functools
import http.server
import os
import sys
import webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows leest MIME-types soms verkeerd uit het register; zo laden de scripts altijd goed.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".json": "application/json",
        ".svg": "image/svg+xml",
        ".html": "text/html",
    }

    def log_message(self, *args):  # houd het venster rustig
        pass


def main():
    handler = functools.partial(Handler, directory=HERE)
    for port in range(8000, 8020):
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
            break
        except OSError:
            continue
    else:
        sys.exit("Geen vrije poort gevonden tussen 8000 en 8019.")

    url = f"http://127.0.0.1:{port}/"
    print(f"De wereldbol draait op {url}")
    print("Laat dit venster open zolang je hem gebruikt. Sluit het venster (of druk Ctrl+C) om te stoppen.")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
