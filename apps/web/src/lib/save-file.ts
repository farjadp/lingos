type Picker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>;

/** `unsure`: the browser took the file, but does not say if it was kept. */
export type Saved = "saved" | "unsure" | "cancelled";

/**
 * Gives a JSON file to the learner and tells the truth about it. Throws if writing failed.
 * `make` runs after the place is picked, because browsers open that window only right after a press.
 */
export async function saveJson(name: string, make: () => Promise<string>): Promise<Saved> {
  const pick = (window as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  let file: FileSystemFileHandle | undefined;
  if (pick)
    try {
      file = await pick.call(window, { suggestedName: name, types: [{ description: "JSON", accept: { "application/json": [".json"] } }] });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // Not allowed here. The usual download still works.
    }
  const blob = new Blob([await make()], { type: "application/json" });
  if (file) {
    const out = await file.createWritable();
    try {
      await out.write(blob);
      await out.close();
    } catch (e) {
      // An older file in this place stays as it was.
      await out.abort().catch(() => {});
      throw e;
    }
    if ((await file.getFile()).size !== blob.size) throw new Error("The file is not complete.");
    return "saved";
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  // Some browsers start reading a little later.
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return "unsure";
}
