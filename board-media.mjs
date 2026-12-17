// Paths are relative to the site. A photo takes priority on the Boards page.
const boardMedia = {
  "la125p-breakout": { photo: "", model: "" },
  "tms-can-node": { photo: "", model: "" },
  "24-24-dual-converter": { photo: "", model: "" },
};

async function loadPhoto(path, alt) {
  const image = new Image();
  image.alt = alt;
  image.decoding = "async";
  image.src = path;
  await image.decode();
  return image;
}

async function showThumbnail(card) {
  const { photo, model } = boardMedia[card.dataset.boardCard];
  const preview = card.querySelector(".board-preview");
  if (photo) {
    try {
      preview.replaceChildren(await loadPhoto(photo, ""));
      return;
    } catch (error) {
      console.warn("Board photo unavailable.", error);
    }
  }
  if (model) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 400;
      canvas.setAttribute("aria-hidden", "true");
      const { drawBoardThumbnail } = await import("./viewer.mjs?v=3");
      await drawBoardThumbnail(canvas, model);
      preview.replaceChildren(canvas);
    } catch (error) {
      console.warn("Board model preview unavailable.", error);
    }
  }
}

async function showBoardMedia(detail) {
  const { photo, model } = boardMedia[detail.dataset.boardDetail];
  const name = detail.querySelector("h1").textContent;
  const media = detail.querySelector(".board-detail-media");
  const missing = media.querySelector(".media-placeholder");
  if (photo) {
    try {
      const image = await loadPhoto(photo, "Physical " + name);
      image.className = "detail-photo";
      media.prepend(image);
      missing.hidden = true;
    } catch (error) {
      console.warn("Board photo unavailable.", error);
    }
  }
  if (model) {
    const viewer = detail.querySelector("template").content.firstElementChild.cloneNode(true);
    viewer.querySelector("#model-name").textContent = name;
    viewer.querySelector("#viewer-kind").textContent = "Board model";
    media.append(viewer);
    missing.hidden = true;
    const { mountViewer } = await import("./viewer.mjs?v=3");
    mountViewer(viewer, { modelUrl: model, modelName: name });
  }
}

const detail = document.querySelector("[data-board-detail]");
if (detail) void showBoardMedia(detail);

const localViewer = document.querySelector("[data-local-viewer]");
if (localViewer) {
  const { mountViewer } = await import("./viewer.mjs?v=3");
  mountViewer(localViewer);
  // Render one CAD thumbnail at a time to keep memory use low on the board index.
  for (const card of document.querySelectorAll("[data-board-card]")) {
    await showThumbnail(card);
  }
}
