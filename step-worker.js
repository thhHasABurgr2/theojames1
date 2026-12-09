importScripts("./occt-import-js.js");

self.onmessage = async ({ data: buffer }) => {
  try {
    const { readStepMesh } = await import("./mesh.mjs?v=2");
    const occt = await occtimportjs({
      locateFile: path => new URL(path, self.location.href).href,
      print: () => {},
      printErr: () => {},
    });
    const imported = occt.ReadStepFile(new Uint8Array(buffer), null);
    const model = readStepMesh(imported);
    self.postMessage({ model }, [model.mesh.buffer]);
  } catch (error) {
    self.postMessage({
      error: error instanceof WebAssembly.RuntimeError ? "This STEP model could not be converted." : error.message,
    });
  }
};
