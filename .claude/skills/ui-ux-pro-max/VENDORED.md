# Vendored skill: UI/UX Pro Max

- Source: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill (`.claude/skills/ui-ux-pro-max`)
- Commit: 8509e35047841af7ea840330e6b583047bdbb724 (2026-12-20)
- License: MIT (see LICENSE)
- Left out: `scripts/tests/` and the sibling skills (banner-design, brand, design, design-system, slides, ui-styling).

Review notes: the scripts use only the Python standard library and search the local CSVs in `data/`.
They make no network calls and run no subprocesses. `--preview` writes an HTML page that loads Google Fonts
when opened in a browser. Run with `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --design-system`.
