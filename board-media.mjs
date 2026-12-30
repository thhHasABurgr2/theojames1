// Paths are relative to the site. A photo takes priority on the Boards page.
const boardMedia = {
  "la125p-breakout": { photo: "", model: "" },
  "tms-can-node": { photo: "", model: "" },
  "24-24-dual-converter": {
    photo: "",
    render: "24-24-component-side.png",
    model: "24-24-dual-converter-v1.step",
    previewMesh: "24-24-dual-converter-v1.mesh.gz",
  },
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
  const { photo, render, model, previewMesh } = boardMedia[card.dataset.boardCard];
  const preview = card.querySelector(".board-preview");
  for (const image of [photo, render].filter(Boolean)) {
    try {
      preview.replaceChildren(await loadPhoto(image, ""));
      return;
    } catch (error) {
      console.warn("Board image unavailable.", error);
    }
  }
  if (model) {
    const message = preview.querySelector("span");
    message.textContent = "Loading CAD preview…";
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 400;
      canvas.setAttribute("aria-hidden", "true");
      const { drawBoardThumbnail } = await import("./viewer.mjs?v=4");
      await drawBoardThumbnail(canvas, model, previewMesh);
      preview.replaceChildren(canvas);
    } catch (error) {
      message.textContent = "Open board to view the model";
      console.warn("Board model preview unavailable.", error);
    }
  }
}

async function showBoardMedia(detail) {
  const { photo, model, previewMesh } = boardMedia[detail.dataset.boardDetail];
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
    const { mountViewer } = await import("./viewer.mjs?v=4");
    mountViewer(viewer, { modelUrl: model, modelName: name, previewMesh });
  }
}

const detail = document.querySelector("[data-board-detail]");
if (detail) {
  const panel = detail.querySelector("[data-interactive-model]");
  if (panel && !panel.open) {
    function showOnOpen() {
      if (!panel.open) return;
      panel.removeEventListener("toggle", showOnOpen);
      void showBoardMedia(detail);
    }
    panel.addEventListener("toggle", showOnOpen);
  } else {
    void showBoardMedia(detail);
  }
}

const localViewer = document.querySelector("[data-local-viewer]");
if (localViewer) {
  const { mountViewer } = await import("./viewer.mjs?v=4");
  mountViewer(localViewer);
  // Render one CAD thumbnail at a time to keep memory use low on the board index.
  for (const card of document.querySelectorAll("[data-board-card]")) {
    await showThumbnail(card);
  }
}
