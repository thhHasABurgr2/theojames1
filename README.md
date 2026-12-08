# Theophilus James · Engineering portfolio

The site uses static HTML, CSS, and JavaScript. It can publish directly from the repository root on GitHub Pages.

## GitHub Pages

1. Put these files at the root of the repository's `main` branch.
2. In the repository's **Settings → Pages**, select **Deploy from a branch**.
3. Select **main** and **/(root)**, then save. GitHub shows the live URL once the build finishes.

To preview locally, run `python -m http.server 8000` from this directory and open `http://localhost:8000`.

## Add a project photo or video

In `index.html`, find the project's `<article>` by its title. To add a photo, create an `assets/` directory, upload the photo there, and paste a figure into the article:

```html
<figure class="project-media">
  <img src="assets/my-photo.jpg" alt="Describe what the photo shows" loading="lazy">
</figure>
```

For an uploaded clip, use `<video class="project-media" src="assets/my-clip.mp4" controls preload="metadata"></video>`. For an embed, paste the provider's iframe inside a `<div class="project-media">` and give the iframe a descriptive title.

## Add a board

Put the STL in `assets/`. On the `<canvas id="board">` element in `index.html`, add `data-model="assets/your-board.stl"` and `data-model-name="Your board name"`. The viewer loads that model when the page opens. Visitors can also open a local STL without sending it to the server.

The viewer reads binary and ASCII STL files up to 32 MB and 500,000 triangles. Its Canvas fallback supports up to 50,000 triangles.
