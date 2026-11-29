"""Helpers shared by the builders of the GM5 practical sites (build/kit in each site's repository).

The sites are made from a copy of parts of the Bioinformatics workbench (which is only read, never changed), the GM5
kit (kit/js, kit/css) and each site's own pages and data.
"""
import hashlib
import html
import json
import os
import re
import shutil
import sys

# the Bioinformatics workbench: set by the builder (--workbench), or a copy next to the site's repository
WB = os.environ.get('WORKBENCH', '')
KIT = os.path.dirname(os.path.abspath(__file__))


def icons():
    src = open(os.path.join(WB, 'assets/js/icons.js'), encoding='utf-8').read()
    out = {}
    for m in re.finditer(r"^\s{4}(\w+):\s*'((?:[^'\\]|\\.)*)',?\s*$", src, re.M):
        out[m.group(1)] = m.group(2).replace("\\'", "'")
    return out


ICONS = {}


def icon(name, cls=''):
    if not ICONS:
        ICONS.update(icons())
    body = ICONS.get(name)
    if body is None:
        raise SystemExit(f'no icon called {name}')
    return (f'<svg class="ic{(" " + cls) if cls else ""}" viewBox="0 0 24 24" width="18" height="18" fill="none" '
            f'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" '
            f'focusable="false">{body}</svg>')


def with_icons(text):
    return re.sub(r'<!--ICON:(\w+)-->', lambda m: icon(m.group(1)), text)


def copy(rel, dst_root, src_root=None, dst_rel=None):
    """copy a file or a folder of the workbench (or another root) to the same place in the site"""
    src = os.path.join(src_root or WB, rel)
    dst = os.path.join(dst_root, dst_rel or rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.isdir(src):
        shutil.copytree(src, dst, dirs_exist_ok=True)
    else:
        shutil.copy2(src, dst)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def write_sums(folder, name='SHA256SUMS'):
    lines = []
    for root, dirs, files in os.walk(folder):
        dirs.sort()
        for f in sorted(files):
            p = os.path.join(root, f)
            rel = os.path.relpath(p, folder)
            if rel == name:
                continue
            lines.append(f'{sha256(p)}  {rel}')
    open(os.path.join(folder, name), 'w').write('\n'.join(lines) + '\n')


# the biowasm programs and the GPL source archives that go with them
SOURCES = {
    'coreutils': ['coreutils-8.32.tar.xz'],
    'diffutils': ['diffutils-3.10.tar.xz'],
    'gawk': ['gawk-5.1.0.tar.xz'],
    'grep': ['grep-3.7.tar.xz', 'grep-3.11.tar.xz', 'pcre2-10.42.tar.bz2'],
    'sed': ['sed-4.8.tar.xz'],
    'bowtie2': ['bowtie2-2.4.2.tar.xz'],
    'bwa': ['bwa-b92993c1161e73167181558856567ef2f367e3f0.tar.gz', 'zlib-1.3.1.tar.gz'],
    'freebayes': ['freebayes-1.3.6-recursive.tar.xz'],
    'pyodide': ['pyodide-314.0.7.tar.gz', 'hiwire-6a1e67280a15d929ebeceee54a6358c9c8d5f697.tar.gz'],
}


def licenses(site, programs, notes):
    """the licence folder of a site: the GPL, the runtime libraries' licences, the build recipes and the source
    archives of the GPL programs that the site carries"""
    L = 'assets/vendor/licenses'
    src = os.path.join(WB, L)
    dst = os.path.join(site, L)
    os.makedirs(os.path.join(dst, 'sources'), exist_ok=True)
    for f in ['GPL-3.0.txt', 'Apache-2.0.txt', 'biowasm-build-manifest.json']:
        shutil.copy2(os.path.join(src, f), os.path.join(dst, f))
    for d in ['biowasm-build', 'runtime-libraries', 'local-patches']:
        shutil.copytree(os.path.join(src, d), os.path.join(dst, d), dirs_exist_ok=True)
    if 'diffutils' in programs:
        shutil.copytree(os.path.join(src, 'diffutils-build'), os.path.join(dst, 'diffutils-build'), dirs_exist_ok=True)
    if 'grep' in programs:
        shutil.copytree(os.path.join(src, 'grep-perl-build'), os.path.join(dst, 'grep-perl-build'), dirs_exist_ok=True)
    if 'bowtie2' in programs:
        shutil.copytree(os.path.join(src, 'bowtie2-build'), os.path.join(dst, 'bowtie2-build'), dirs_exist_ok=True)
    if any(p in programs for p in ('bwa', 'mosdepth', 'delly', 'cutadapt', 'pyodide')):
        shutil.copytree(os.path.join(src, 'genomics-wasm-build'), os.path.join(dst, 'genomics-wasm-build'), dirs_exist_ok=True)
    archives = []
    for p in programs:
        archives += SOURCES.get(p, [])
    for a in archives:
        shutil.copy2(os.path.join(src, 'sources', a), os.path.join(dst, 'sources', a))
    allsrc = json.load(open(os.path.join(src, 'source-archives.json')))
    keep = [e for e in allsrc if os.path.basename(e['file']) in archives]
    json.dump(keep, open(os.path.join(dst, 'source-archives.json'), 'w'), indent=1)
    open(os.path.join(dst, 'sources', 'README.txt'), 'w').write(
        'The source code of the bundled programs that are under the GNU General Public License\n'
        '=====================================================================================\n'
        'The GNU General Public License asks whoever passes these programs on, and a public web site does, to offer\n'
        'their source code with them. Keep the archives here, with the site. ../source-archives.json says where each\n'
        'one came from; ../SHA256SUMS has their checksums (cd .. && sha256sum -c SHA256SUMS).\n\n'
        + ''.join(f'  {a}\n' for a in archives))
    open(os.path.join(dst, 'README.txt'), 'w').write(notes)
    write_sums(dst)


def third_party_rows(keys):
    """the rows of the workbench's THIRD_PARTY.md that name one of keys (case-sensitive substrings)"""
    rows = []
    for line in open(os.path.join(WB, 'THIRD_PARTY.md'), encoding='utf-8'):
        if line.startswith('|') and any(k in line for k in keys) and not line.startswith('| ---'):
            rows.append(line.rstrip('\n'))
    return rows


BRAND_SVG = ('<svg class="brand-mark" viewBox="0 0 128 128" aria-hidden="true"><rect x="4" y="4" width="120" height="120" rx="26" fill="#20384E"/>'
             '<rect x="21" y="23" width="27" height="27" fill="none" stroke="#F5FAFC" stroke-width="7"/>'
             '<circle cx="93" cy="36.5" r="13.5" fill="none" stroke="#F5FAFC" stroke-width="7"/>'
             '<path d="M48 36.5H79.5M64 36.5V75" fill="none" stroke="#F5FAFC" stroke-width="7"/>'
             '<rect x="49" y="75" width="30" height="30" fill="#62D5BD"/></svg>')
FAVICON = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 128 128'%3E%3Crect x='4' y='4' width='120' height='120' rx='26' fill='%2320384E'/%3E"
           "%3Crect x='21' y='23' width='27' height='27' fill='none' stroke='%23F5FAFC' stroke-width='9'/%3E"
           "%3Ccircle cx='93' cy='36.5' r='13.5' fill='none' stroke='%23F5FAFC' stroke-width='9'/%3E"
           "%3Cpath d='M48 36.5H79.5M64 36.5V75' fill='none' stroke='%23F5FAFC' stroke-width='9'/%3E"
           "%3Crect x='49' y='75' width='30' height='30' fill='%2362D5BD'/%3E%3C/svg%3E")


def check_links(site):
    """every src and href of the site's HTML pages that points into the site exists"""
    bad = []
    for f in os.listdir(site):
        if not f.endswith('.html'):
            continue
        text = open(os.path.join(site, f), encoding='utf-8').read()
        for m in re.finditer(r'(?:src|href)="([^"#?:]+)', text):
            ref = m.group(1)
            if ref.startswith(('http', 'data', 'mailto', '//')):
                continue
            if not os.path.exists(os.path.join(site, ref)):
                bad.append(f'{f}: {ref}')
    if bad:
        raise SystemExit('missing files:\n' + '\n'.join(bad))
