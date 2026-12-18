import http.server, os, sys
os.chdir(os.path.dirname(os.path.abspath(__file__)))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
H = http.server.SimpleHTTPRequestHandler
H.extensions_map.update({'.wasm': 'application/wasm', '.js': 'text/javascript', '.html': 'text/html'})
print('Revisor de partidas en http://localhost:%d/  (cierra esta ventana para detenerlo)' % port)
http.server.ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
