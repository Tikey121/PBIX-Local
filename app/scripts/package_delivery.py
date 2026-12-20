"""Build the release ZIP from the same output directory used by build-win.mjs."""
import hashlib
import json
import os
from pathlib import Path
import zipfile

app = Path(__file__).resolve().parents[1]
version = json.loads((app / 'package.json').read_text(encoding='utf-8'))['version']
output = app / (os.environ.get('PBIX_BUILD_OUTPUT') or 'release-current')
exe = output / f'PBIX-Local-{version}-portable.exe'
package = output / f'PBIX-Local-{version}-Offline.zip'
signing = ''
if os.environ.get('PBIX_SIGN_CERT_SHA1'):
    signing = (
        '\nСборка подписана собственным сертификатом проекта Tikey121 - PBIX Local.\n'
        'Windows не доверяет ему автоматически. Устанавливать сертификат не нужно.\n'
        'Для проверки подписи скачайте SHA256SUMS.txt и SHA256SUMS.txt.p7s со страницы\n'
        'релиза в отдельную папку. Внутри ZIP находится только сумма EXE. Инструкция\n'
        f'https://github.com/Tikey121/PBIX-Local/blob/v{version}-offline/docs/windows-release.md\n'
    )
readme = (app / 'delivery' / 'README.txt').read_text(encoding='utf-8').replace('{version}', version).replace('{signing}', signing)
licenses = [app / 'public' / 'licenses' / name for name in (
    'exceljs-LICENSE.txt', 'ibm-plex-mono-LICENSE.txt', 'lucide-LICENSE.txt',
    'manrope-LICENSE.txt', 'pbixview-LICENSE.txt', 'pbixview-NOTICE.txt',
)]
licenses += [output / 'win-unpacked' / name for name in ('LICENSE.electron.txt', 'LICENSES.chromium.html')]


def digest(path):
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


checksum = f'{digest(exe)}  {exe.name}\n'
with zipfile.ZipFile(package, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.write(exe, exe.name)
    archive.writestr('README.txt', readme)
    archive.writestr('SHA256SUMS.txt', checksum)
    for file in licenses:
        archive.write(file, 'licenses/' + file.name)

with zipfile.ZipFile(package) as archive:
    if archive.testzip() or len(archive.namelist()) != 11:
        raise ValueError('Invalid release package')
    with archive.open(exe.name) as file:
        if hashlib.file_digest(file, 'sha256').hexdigest() != digest(exe):
            raise ValueError('Packaged executable does not match the original')

checksums = checksum + f'{digest(package)}  {package.name}\n'
# The exact same bytes are used for the detached CMS signature and Git.
(output / 'SHA256SUMS.txt').write_bytes(checksums.encode('ascii'))
print(checksums)
