import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";

export async function readPlan(file, progress) {
  if (file.size > 15 * 1024 * 1024) throw Error("Arquivo maior que 15 MB.");
  if (/\.csv$/i.test(file.name)) return readCSV(await file.text());
  if (!file.type.startsWith("image/") && !/\.pdf$/i.test(file.name))
    return file.text();
  let worker, doc;
  async function recognize(image) {
    progress("Lendo imagem…");
    if (!worker) {
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("por", 1, {
        workerPath,
        corePath: new URL(corePath, location.href).href,
        langPath: location.origin + "/ocr",
        workerBlobURL: false,
      });
    }
    return (await worker.recognize(image)).data.text;
  }
  try {
    if (file.type.startsWith("image/")) return await recognize(file);
    const pdf = await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc = (
      await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
    ).default;
    doc = await pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
    }).promise;
    if (doc.numPages > 8) throw Error("Selecione um PDF com até 8 páginas.");
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      progress("Lendo página " + i + " de " + doc.numPages);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => item.str + (item.hasEOL ? "\n" : " "))
        .join("");
      if (/\d\s*[×x]\s*\d/i.test(text)) {
        pages.push(text);
        continue;
      }
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(3, 2000 / Math.max(base.width, base.height)),
      });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext("2d"), viewport })
        .promise;
      pages.push(await recognize(canvas));
    }
    return pages.join("\n");
  } finally {
    await worker?.terminate();
    await doc?.destroy();
  }
}

async function readCSV(raw) {
  const { default: Papa } = await import("papaparse");
  const { data, errors } = Papa.parse(raw, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (name) =>
      name
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, ""),
  });
  if (errors.length || !data.length) throw Error("CSV inválido");
  const dates = new Set(data.map((row) => row.date).filter(Boolean));
  if (dates.size > 1)
    throw Error(
      "Para importar o histórico em CSV, selecione os exercícios de um único treino.",
    );
  return data
    .map((row) => {
      const machine = row.machine || row.exercicio;
      const count = row.series || 1;
      const reps = row.reps || row.repeticoes;
      const kg = row.weight || row.carga;
      const warm =
        row.set_type === "warmup" || row.tipo?.toLowerCase() === "aquecimento";
      if (!machine || !/^\d{1,2}$/.test(count) || !reps)
        throw Error("CSV inválido");
      return [
        row.group || row.grupo || "",
        machine +
          " " +
          count +
          "x" +
          reps +
          (warm ? " aquecimento" : "") +
          (kg ? " " + kg.replace(/\s*kg$/i, "") + " kg" : ""),
      ].join("\n");
    })
    .join("\n");
}
