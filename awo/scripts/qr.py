"""Create a QR code only after deploying AWO to a real HTTPS address."""
import sys
from urllib.parse import urlparse
import qrcode

if len(sys.argv) != 2:
    raise SystemExit('Usage: python scripts/qr.py https://your-public-host/')
url = sys.argv[1]
p = urlparse(url)
if p.scheme != 'https' or not p.hostname or p.hostname in ('localhost','127.0.0.1','example.com'):
    raise SystemExit('Enter your actual public HTTPS address.')
qrcode.make(url).save('AWO-QR.png')
print('AWO-QR.png:', url)
