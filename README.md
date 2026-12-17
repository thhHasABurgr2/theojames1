# Theophilus James · Engineering portfolio

GitHub Pages publishes the static files from the root of `main`. For a local preview, run `python -m http.server 8000` in this directory and open `http://localhost:8000`.

## Add a board photo or model

Upload the board photo and STEP or STL model to the repository. In `board-media.mjs`, enter the paths in the board’s `photo` and `model` fields. Leave either field empty if that file is pending. For example:

```js
"la125p-breakout": { photo: "assets/la125p.jpg", model: "assets/la125p.step" },
```

The card uses the photo when available and otherwise renders the CAD model. The board page can show both. Add project notes to the matching HTML file. The general viewer on `boards.html` also opens files from the visitor’s device.

The 24-24 converter entry also has a `previewMesh` file generated from its STEP assembly to speed up loading. If you replace that STEP file, clear the old `previewMesh` field or replace it with a mesh generated from the new file.

The viewer reads binary and ASCII STL and STEP (`.step` or `.stp`) files up to 32 MB and 500,000 display triangles. The Canvas fallback supports up to 50,000 triangles.

## Add project media or replace the résumé

Find the project’s `<article>` in `index.html`. Paste a photo, video, or embed inside it, using the `project-media` class on its container. Replace `theophilus-james-resume.pdf` to update the résumé page.

## STEP importer

Open CASCADE loads only when the browser opens a STEP model. The unmodified JavaScript and WebAssembly files come from [occt-import-js 0.0.23](https://www.npmjs.com/package/occt-import-js/v/0.0.23). See its [corresponding source](https://github.com/kovacsv/occt-import-js/tree/0.0.23), the [importer license](license.occt-import-js.txt), and the [Open CASCADE license and exception](license.occt.txt).
