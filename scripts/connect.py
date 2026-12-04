"""Read a Linear credential without echoing it or putting it in shell history."""
import getpass, os, pathlib, re
key = getpass.getpass('Linear API key (hidden): ').strip()
if not re.fullmatch(r'[A-Za-z0-9_\-]{16,}', key):
    raise SystemExit('Invalid key format; nothing was saved.')
path = pathlib.Path(__file__).resolve().parent.parent / '.env'
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
os.fchmod(fd, 0o600)
with os.fdopen(fd, 'w') as f:
    f.write('LINEAR_API_KEY=' + key + '\n')
print('Credential saved privately. Restart the canvas server, then press Pull.')
