# Tavi Desktop launcher

This Node.js launcher runs the [Tavi Desktop release](https://github.com/mibuchik/tavi-desktop/releases) matching the version in this directory’s `package.json`. It supports Linux x64 and Windows x64 with Node.js 20 or later.

Run it from the repository root. The launcher has no external dependencies.

```bash
node npm-launcher/bin/tavi-desktop.mjs --help
node npm-launcher/bin/tavi-desktop.mjs
```

Use `--quick` to open Quick Entry. On Windows, `--install-setup` runs the NSIS installer instead of launching the portable ZIP.

The first run checks the download against the release’s `SHA256SUMS.txt` and caches the verified file. Releases through v0.4.1 keep their original names and appearance. To run the current source, follow the [build instructions](https://github.com/mibuchik/tavi-desktop#setup-and-build).

[GNU AGPL-3.0-or-later](LICENSE)
