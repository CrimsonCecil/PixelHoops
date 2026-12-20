"""Compare live Guangzhou files with a git commit, independently of the current checkout."""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://106.52.182.254'
CORE = ['index.html', 'js/game.js', 'js/main.js', 'js/roster.js', 'js/team3.js', 'js/courts.js']


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def read(path):
    # No redirect or alternate host. Keep TLS verification enabled.
    url = SITE + '/' + path + '?verify=' + str(time.time_ns())
    return subprocess.check_output(['curl', '--fail', '--silent', '--show-error', '--compressed',
                                    '--max-time', '360' if path.endswith('.mp4') else '120',
                                    '--connect-timeout', '12', '--retry', '1', url])


def digest(b):
    return hashlib.sha256(b).hexdigest()[:16]


def compare(rev, path):
    expected = git('show', rev + ':' + path)
    if path == 'index.html' and SITE.endswith(':8443'):
        if expected.count(b'window.__API_BASE__=location.origin;') != 1:
            raise ValueError('Mobile build must use same-origin API')
    elif path == 'index.html':
        expected, n = re.subn(rb"window\.__API_BASE__\s*=\s*'[^']*'",
                             b"window.__API_BASE__='" + SITE.encode() + b"'", expected)
        if n != 1:
            raise ValueError('Expected one API origin in index.html')
    actual = read(path)
    if actual != expected:
        print('MISMATCH', path, 'expected', digest(expected), 'got', digest(actual), flush=True)
        return False
    print('OK', path, len(actual), digest(actual), flush=True)
    return True


def main():
    global SITE
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--mobile', action='store_true', help='Check the isolated mobile preview on port 8443')
    cli.add_argument('revision', nargs='?')
    cli.add_argument('files', nargs='*', help='Additional public runtime files to validate')
    args = cli.parse_args()
    if args.mobile:
        SITE += ':8443'
        args.files.extend(['mobile-duel.css', 'js/duel.js', 'js/mobile-camera.js', 'js/voice.js'])
    if not args.revision:
        args.revision = 'origin/codex/mobile-1v1' if args.mobile else 'origin/main'
    rev = git('rev-parse', '--verify', '--end-of-options', args.revision+'^{commit}').decode().strip()
    files = list(dict.fromkeys(CORE + args.files))
    for path in files:
        if not re.fullmatch(r'[a-zA-Z0-9_./-]+', path) or '..' in path or path.startswith('/'):
            cli.error('Expected repository-relative runtime path')
    print(SITE, rev, flush=True)
    health = json.loads(read('api/health'))
    if health.get('ok') is not True:
        raise ValueError('Health check failed')
    if not compare(rev, 'index.html'):
        return 1
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(lambda path: compare(rev, path), files[1:]))
    if not all(results) or not compare(rev, 'index.html'):
        return 1
    print('MATCH', len(files), 'files. Verify the changed gameplay in a fresh browser session.')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        sys.exit('Guangzhou verification incomplete: ' + str(exc))
