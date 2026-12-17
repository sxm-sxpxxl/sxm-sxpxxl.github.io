# sxm-sxpxxl

My personal site: **https://sxm-sxpxxl.github.io**

## What's there

- **About**: who I am, plus credits for the sounds of the site.
- **SXM Tools**: my Unity tools (UI Line Chart, UI Factory) with their FAQ and known issues.
- **Études**: small projects and experiments.
- **Metta Corpse**: the games I am working toward.
- **Contact**: a form for questions and bug reports.

## How it is built

- [Zola](https://www.getzola.org/) builds the static site from `content/`, `templates/` and `sass/`. The scripts in
  `static/js/` are plain ES modules with no dependencies.
- Products, FAQ, known issues and études live in Notion. `tools/data/` pulls them into `data/` at build time,
  together with package versions from GitHub.
- GitHub Actions (`.github/workflows/site.yml`) runs the tests, builds the site and deploys it to GitHub Pages on every
  push to `main` and whenever the data changes.
- A Cloudflare Worker (`worker/`) takes the contact form and wakes the build when Notion changes.

## Running it locally

You need Zola 0.23 and Node 24.

```sh
zola serve   # http://127.0.0.1:1111
npm test     # builds into .test-public and runs the tests on the committed data in data/
```

## License

All rights reserved. The code is public to read and learn from; the photos, texts, music and other content may not be
reused without permission.

Third-party assets keep their own licenses: the sounds are credited on the About page, and the fonts are under the SIL
Open Font License, with each `OFL.txt` next to its font in `static/fonts/`.
