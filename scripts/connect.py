"""Add or refresh a workspace connection without echoing its credential."""
import getpass, json, re, urllib.request, urllib.error
key = getpass.getpass('Linear API key (hidden): ').strip()
if not re.fullmatch(r'[A-Za-z0-9_\-]{16,}', key):
    raise SystemExit('Invalid key format; nothing was saved.')
request = urllib.request.Request('http://127.0.0.1:8787/api/connect',
    data=json.dumps({'key': key}).encode(), headers={'Content-Type': 'application/json'})
try:
    with urllib.request.urlopen(request, timeout=65) as response:
        result = json.load(response)
    print('Connected to ' + result['workspace'] + '. Refresh Connections in the canvas to choose import teams.')
except urllib.error.HTTPError:
    raise SystemExit('Could not verify this key. Check its Linear permissions and try again.')
except urllib.error.URLError:
    raise SystemExit('Start the local canvas server first, then retry.')
