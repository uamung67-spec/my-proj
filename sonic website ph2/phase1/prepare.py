#!/usr/bin/env python3
"""Offline, version-locked SONIC phase 1 preparation. Never edits the current checkout."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
ARCHIVE = 'sonic-digital-studio-website-without-seo.zip'
IGNORED = {'node_modules', '.git', '.next', 'storage', '__MACOSX', '.DS_Store'}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unpack(archive, tree):
    require(archive.name == ARCHIVE, 'تنها فایل مجاز: ' + ARCHIVE)
    require(archive.is_file(), 'فایل ورودی پیدا نشد.')
    with zipfile.ZipFile(archive) as source:
        entries = {}
        for info in source.infolist():
            entry = PurePosixPath(info.filename)
            require(not entry.is_absolute() and '..' not in entry.parts and '\\' not in info.filename and ':' not in info.filename,
                    'مسیر نامعتبر در بایگانی')
            if info.is_dir() or IGNORED.intersection(entry.parts) or entry.name.startswith('.env'):
                continue
            require(not stat.S_ISLNK(info.external_attr >> 16), 'پیوند نمادین پشتیبانی نمی‌شود.')
            require(entry not in entries, 'نام تکراری در بایگانی: ' + str(entry))
            entries[entry] = info
        roots = [f.parent.parent.parent for f in entries if f.parts[-3:] == ('src', 'db', 'schema.ts')]
        require(len(roots) == 1, 'ریشه یکتای پروژه پیدا نشد.')
        root = roots[0]
        total = 0
        for entry, info in entries.items():
            if root not in entry.parents:
                continue
            require(entry.name != 'AGENTS.md', 'راهنمای AGENTS.md باید پیش از اعمال تغییرات دستی بررسی شود.')
            total += info.file_size
            require(total <= 1024**3, 'حجم سورس برای بررسی خودکار بیش از حد مجاز است.')
            target = tree / entry.relative_to(root)
            target.parent.mkdir(parents=True, exist_ok=True)
            with source.open(info) as src, target.open('xb') as output:
                shutil.copyfileobj(src, output)


def verify(tree, expected, strict=False):
    names = set(expected)
    if strict:
        for folder in ('src', 'drizzle', 'tests'):
            names.update(p.relative_to(tree).as_posix() for p in (tree / folder).rglob('*') if p.is_file())
    mismatches = [name for name in sorted(names) if not (tree / name).is_file() or digest(tree / name) != expected.get(name)]
    require(not mismatches, 'تطبیق نسخه رد شد. پرونده‌های مفقود، تازه یا متفاوت:\n' + '\n'.join(mismatches))


def prepare(archive, destination):
    manifest = json.loads((HERE / 'compatibility.json').read_text(encoding='utf-8'))
    if destination:
        require(not destination.exists() and not destination.is_symlink(), 'مسیر خروجی باید تازه باشد.')
    parent = destination.parent.resolve() if destination else None
    with tempfile.TemporaryDirectory(prefix='sonic-check-', dir=parent) as tmp:
        tree = Path(tmp) / 'project'
        tree.mkdir()
        unpack(archive, tree)
        verify(tree, manifest['inputs'], strict=True)
        require(digest(HERE / 'phase1.patch') == manifest['patch'], 'محتوای وصله تغییر کرده است.')
        require(digest(HERE / 'e2e.mjs.in') == manifest['outputs']['tests/e2e.mjs'], 'نسخه آزمون تغییر کرده است.')
        for item in manifest['outputs']:
            if item not in manifest['inputs']:
                require(not (tree / item).exists(), 'مقصد تغییر از قبل وجود دارد: ' + item)
        env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
        env['GIT_CEILING_DIRECTORIES'] = str(Path(tmp).resolve())
        # No repository, hooks, npm scripts, database connection, seed or migrations.
        for mode in (['--check'], []):
            subprocess.run(['git', 'apply', '--whitespace=error-all', *mode, str(HERE / 'phase1.patch')], cwd=tree, env=env, check=True)
        # Ship the new E2E in full rather than distribute removed test credentials in a diff.
        shutil.copyfile(HERE / 'e2e.mjs.in', tree / 'tests/e2e.mjs')
        verify(tree, {**manifest['inputs'], **manifest['outputs']}, strict=True)
        if destination:
            require(not destination.exists(), 'مسیر خروجی در طول بررسی تغییر کرد.')
            tree.rename(destination)
            print('پوشه جدید برای آزمون آماده شد:', destination)
        else:
            print('سورس و نتیجه اعمال آزمایشی وصله منطبق‌اند. تغییری ذخیره نشد.')


def main():
    parser = argparse.ArgumentParser(description='کنترل نسخه و آماده‌سازی آفلاین فاز اول')
    parser.add_argument('archive', type=Path, help=ARCHIVE)
    parser.add_argument('destination', type=Path, nargs='?', help='پوشه جدید خروجی؛ بدون آن فقط کنترل انجام می‌شود')
    args = parser.parse_args()
    try:
        prepare(args.archive, args.destination)
    except (ValueError, OSError, zipfile.BadZipFile, RuntimeError, subprocess.CalledProcessError) as error:
        print('توقف ایمن:', error, file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
