import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

async function openNotes(page: Page) {
  await page.goto("/notes");
  await expect(page.getByRole("button", { name: "New note", exact: true })).toBeEnabled();
}

test("saves standalone notes and attachments alongside existing problem notes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("dsa-sheet-progress-v1")) {
      localStorage.setItem(
        "dsa-sheet-progress-v1",
        JSON.stringify({
          "two-sum": { notes: "Remember the two-sum complement." },
        }),
      );
    }
  });

  await openNotes(page);
  await page.getByRole("button", { name: "New note", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Queue invariants");
  await dialog.getByLabel("Note text").fill("A FIFO queue removes the oldest element.");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "worksheet.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Queue worksheet"),
  });
  await dialog.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("status")).toHaveText("Note saved.");

  await openNotes(page);
  await page.getByRole("searchbox", { name: "Search personal notes" }).fill("FIFO");
  await page.getByRole("button", { name: /Queue invariants/ }).click();
  await expect(dialog.getByLabel("Note text")).toHaveValue(
    "A FIFO queue removes the oldest element.",
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Download worksheet.txt" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("worksheet.txt");
  expect(await readFile(await download.path(), "utf8")).toBe("Queue worksheet");
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("tab", { name: "Problem notes" }).click();
  await expect(page.getByText("Remember the two-sum complement.")).toBeVisible();
});

test("saves and reopens a themed blackboard with undoable strokes", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("dsa-sheet-theme", "dark");
    localStorage.setItem("dsa-studio-theme-preset", "cozy-room");
  });

  await openNotes(page);
  await page.getByRole("button", { name: "New board" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Binary tree sketch");
  const board = dialog.getByRole("img", { name: "Blackboard drawing area" });
  await expect(board).toBeVisible();
  await expect(board.locator("..")).toHaveClass(/bg-surface-muted/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "cozy-room");
  const painted = () =>
    board.evaluate((element: HTMLCanvasElement) => {
      const { width, height } = element;
      const pixels = element.getContext("2d")!.getImageData(0, 0, width, height).data;
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    });
  const bounds = (await board.boundingBox())!;
  const startX = bounds.x + bounds.width * 0.25;
  const startY = bounds.y + bounds.height * 0.25;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 75, startY + 45, { steps: 8 });
  await page.mouse.up();
  await expect.poll(painted).toBe(true);
  await dialog.getByRole("button", { name: "Undo stroke" }).click();
  await expect.poll(painted).toBe(false);
  await dialog.getByRole("button", { name: "Redo stroke" }).click();
  await expect.poll(painted).toBe(true);
  await dialog.getByRole("button", { name: "Save board" }).click();
  await expect(page.getByRole("status")).toHaveText("Board saved.");

  await openNotes(page);
  await page.getByRole("button", { name: /Binary tree sketch/ }).click();
  await expect(dialog.getByLabel("Title")).toHaveValue("Binary tree sketch");
  await expect.poll(painted).toBe(true);

  await dialog.getByRole("button", { name: "Clear board" }).click();
  await expect.poll(painted).toBe(false);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Save changes before closing?" });
  await expect(confirmation).toBeVisible();
  await expect(confirmation.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await confirmation.getByRole("button", { name: "Keep editing" }).click();
  await expect(confirmation).toHaveCount(0);
  await expect.poll(painted).toBe(false);

  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await confirmation.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("button", { name: /Binary tree sketch/ }).click();
  await expect.poll(painted).toBe(true);

  await dialog.getByRole("button", { name: "Clear board" }).click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await confirmation.getByRole("button", { name: "Save and close" }).click();
  await expect(page.getByRole("status")).toHaveText("Board saved.");
  await openNotes(page);
  await page.getByRole("button", { name: /Binary tree sketch/ }).click();
  await expect.poll(painted).toBe(false);
});

interface BackupNote {
  id: string;
  kind: "note" | "board";
  title: string;
  text: string;
  strokes: unknown[];
  attachments: { id: string; name: string; type: string; data: string }[];
}

interface NotesArchive {
  format: string;
  version: number;
  notes: BackupNote[];
}

async function downloadBackup(page: Page): Promise<NotesArchive> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export backup" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("dsa-studio-notes-backup.json");
  return JSON.parse(await readFile(await download.path(), "utf8"));
}

async function selectBackup(page: Page, backup: NotesArchive) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Import backup" }).click(),
  ]);
  await chooser.setFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
}

test("exports a note, board and attachment and restores them as copies", async ({
  page,
}, testInfo) => {
  await openNotes(page);
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await dialog.getByLabel("Title").fill("Backup study note");
  await dialog.getByLabel("Note text").fill("Trace the queue before changing it.");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "trace.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Original trace"),
  });
  await dialog.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("status")).toHaveText("Note saved.");

  await page.getByRole("button", { name: "New board" }).click();
  await dialog.getByLabel("Title").fill("Backup blackboard");
  const board = dialog.getByRole("img", { name: "Blackboard drawing area" });
  await board.click({ position: { x: 40, y: 45 } });
  await dialog.getByRole("button", { name: "Save board" }).click();
  await expect(page.getByRole("status")).toHaveText("Board saved.");

  const backup = await downloadBackup(page);
  expect(backup).toMatchObject({ format: "dsa-studio-personal-notes", version: 1 });
  expect(backup.notes).toHaveLength(2);
  const note = backup.notes.find((item) => item.title === "Backup study note")!;
  const savedBoard = backup.notes.find((item) => item.title === "Backup blackboard")!;
  expect(note.text).toBe("Trace the queue before changing it.");
  expect(note).not.toHaveProperty("owner");
  expect(note.attachments).toHaveLength(1);
  expect(Buffer.from(note.attachments[0].data, "base64").toString()).toBe("Original trace");
  expect(savedBoard.strokes).not.toHaveLength(0);

  await selectBackup(page, backup);
  const preview = page.getByRole("dialog", { name: "Review notes backup" });
  await expect(preview.getByText("Backup study note")).toBeVisible();
  await expect(preview.getByText("Note · 1 attachment")).toBeVisible();
  await expect(preview.getByText("Backup blackboard")).toBeVisible();
  await preview.screenshot({ path: testInfo.outputPath("notes-backup-preview.png") });
  await preview.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: /Backup study note/ })).toHaveCount(1);

  await selectBackup(page, backup);
  await preview.getByRole("button", { name: "Restore copies" }).click();
  await expect(page.getByRole("status")).toHaveText("Restored 2 copies.");
  await openNotes(page);
  await expect(page.getByRole("button", { name: /Backup study note/ })).toHaveCount(2);
  await expect(page.getByRole("button", { name: /Backup blackboard/ })).toHaveCount(2);

  const restored = await downloadBackup(page);
  expect(new Set(restored.notes.map((item) => item.id)).size).toBe(4);
  for (const original of backup.notes) {
    const copy = restored.notes.find(
      (item) => item.title === original.title && item.id !== original.id,
    );
    expect(copy).toMatchObject({
      kind: original.kind,
      text: original.text,
      strokes: original.strokes,
      attachments: original.attachments,
    });
  }
});

test("retains the original library when a backup is invalid or a write fails", async ({ page }) => {
  await openNotes(page);
  await page.getByRole("button", { name: "New note", exact: true }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Title").fill("Keep existing note");
  await editor.getByLabel("Note text").fill("This note must survive both failed attempts.");
  await editor.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("status")).toHaveText("Note saved.");
  const original = await downloadBackup(page);
  const [existing] = original.notes;
  const incoming = {
    ...original,
    notes: [
      { ...existing, id: "backup-note-one", title: "First backup copy" },
      { ...existing, id: "backup-note-two", title: "Second backup copy" },
    ],
  };

  await selectBackup(page, { ...incoming, version: 99 });
  await expect(page.getByRole("status")).toHaveText(
    "This file isn't a valid DSA Studio notes backup. Your saved items are unchanged.",
  );
  await expect(page.getByRole("dialog", { name: "Review notes backup" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Keep existing note/ })).toHaveCount(1);

  await page.evaluate((existingId) => {
    const randomUUID = crypto.randomUUID.bind(crypto);
    let calls = 0;
    crypto.randomUUID = () =>
      ++calls === 2 ? (existingId as ReturnType<Crypto["randomUUID"]>) : randomUUID();
  }, existing.id);
  await selectBackup(page, incoming);
  await page.getByRole("button", { name: "Restore copies" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Couldn't restore the backup. Your saved items are unchanged.",
  );
  await openNotes(page);
  expect(await downloadBackup(page)).toEqual(original);
  await expect(page.getByRole("button", { name: /First backup copy/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Second backup copy/ })).toHaveCount(0);

  await selectBackup(page, incoming);
  await page.getByRole("button", { name: "Restore copies" }).click();
  await expect(page.getByRole("status")).toHaveText("Restored 2 copies.");
  await expect(page.getByRole("button", { name: /Keep existing note/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /First backup copy/ })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Second backup copy/ })).toHaveCount(1);
});

test("rejects oversized backups before preview and recovers with a valid file", async ({
  page,
}) => {
  await openNotes(page);
  const original = { format: "dsa-studio-personal-notes", version: 1 };
  const preview = page.getByRole("dialog", { name: "Review notes backup" });
  const input = page.getByLabel("Notes backup file");

  await input.evaluate((element) => {
    const file = new File([new Uint8Array(24 * 1024 * 1024 + 1)], "oversized.json");
    // If the oversized file is read, it fails with the malformed-backup error instead.
    const readFile = File.prototype.text;
    File.prototype.text = function () {
      if (this.name === "oversized.json") throw new Error("Oversized files must not be read");
      return readFile.call(this);
    };
    const transfer = new DataTransfer();
    transfer.items.add(file);
    (element as HTMLInputElement).files = transfer.files;
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.getByRole("status")).toHaveText(
    "Notes backups are limited to 24 MiB per file. Your saved items are unchanged.",
  );
  await expect(preview).toHaveCount(0);

  const item: BackupNote = {
    id: "first",
    kind: "note",
    title: "Recovered after rejection",
    text: "",
    strokes: [],
    attachments: [],
  };
  const notes = Array.from({ length: 501 }, (_, index) => ({ ...item, id: String(index) }));
  await selectBackup(page, { ...original, notes });
  await expect(page.getByRole("status")).toHaveText(
    "Notes backups are limited to 500 items per file. Your saved items are unchanged.",
  );
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Export backup" })).toBeDisabled();

  await selectBackup(page, { ...original, notes: notes.slice(1) });
  await preview.getByRole("button", { name: "Restore copies" }).click();
  await expect(page.getByRole("status")).toHaveText("Restored 500 copies.");
  expect((await downloadBackup(page)).notes).toHaveLength(500);

  await selectBackup(page, { ...original, notes: [item] });
  await preview.getByRole("button", { name: "Restore copies" }).click();
  await expect(page.getByRole("status")).toHaveText("Restored 1 copy.");
  await page.getByRole("button", { name: "Export backup" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Notes backups are limited to 500 items per file.",
  );
});

test("export rejects an oversized combined payload before encoding attachments", async ({
  page,
}) => {
  await openNotes(page);
  const original = { format: "dsa-studio-personal-notes", version: 1 };
  const preview = page.getByRole("dialog", { name: "Review notes backup" });
  const note: BackupNote = {
    id: "file-note",
    kind: "note",
    title: "Full-size attachment",
    text: "A note with Unicode: 多字节",
    strokes: [],
    attachments: [
      {
        id: "attachment",
        name: "full-size.txt",
        type: "text/plain",
        data: Buffer.alloc(10 * 1024 * 1024, 97).toString("base64"),
      },
    ],
  };

  // Send each backup separately. Each import fits, but the combined export does not.
  for (const title of ["First attachment", "Second attachment"]) {
    await selectBackup(page, { ...original, notes: [{ ...note, title }] });
    await preview.getByRole("button", { name: "Restore copies" }).click();
    await expect(page.getByRole("status")).toHaveText("Restored 1 copy.");
    if (title === "First attachment") {
      expect((await downloadBackup(page)).notes[0].attachments[0].data).toBe(
        note.attachments[0].data,
      );
    }
  }

  await page.evaluate(() => {
    Blob.prototype.arrayBuffer = () => {
      throw new Error("Attachments must not be encoded when the combined backup is too large");
    };
  });
  await page.getByRole("button", { name: "Export backup" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Notes backups are limited to 24 MiB per file.",
  );
  await expect(page.getByRole("button", { name: /First attachment/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Second attachment/ })).toBeVisible();
});

test("combines item type and attachments with search and clears all filters", async ({ page }) => {
  await openNotes(page);
  const dialog = page.getByRole("dialog");
  for (const title of ["Graph traversal", "Queue invariants"]) {
    await page.getByRole("button", { name: "New note", exact: true }).click();
    await dialog.getByLabel("Title").fill(title);
    if (title === "Graph traversal") {
      await dialog.locator('input[type="file"]').setInputFiles(
        ["bfs.txt", "dfs.txt"].map((name) => ({
          name,
          mimeType: "text/plain",
          buffer: Buffer.from(name),
        })),
      );
    }
    await dialog.getByRole("button", { name: "Save note" }).click();
    await expect(dialog).toBeHidden();
  }
  await page.getByRole("button", { name: "New board" }).click();
  await dialog.getByLabel("Title").fill("Graph sketch");
  await dialog.getByRole("button", { name: "Save board" }).click();
  await expect(dialog).toBeHidden();
  const library = page.getByRole("region", { name: "Personal notes and boards" });
  const search = library.getByRole("searchbox");
  const attachments = library.getByRole("checkbox", { name: "Has attachments" });
  const types = library.getByRole("group", { name: "Item type" });
  await expect(library.getByText("3 of 3 items")).toBeVisible();
  await search.fill("GRAPH");
  await expect(library.getByText("2 of 3 items")).toBeVisible();
  await types.getByText("Notes", { exact: true }).click();
  await expect(library.getByText("1 of 3 items")).toBeVisible();
  await attachments.check();
  await expect(library.getByText("2 files")).toBeVisible();
  await types.getByText("Blackboards").click();
  await expect(library.getByText("0 of 3 items")).toBeVisible();
  await expect(library.getByText("No matching notes or boards")).toBeVisible();
  await attachments.uncheck();
  await expect(library.getByText("Graph sketch")).toBeVisible();
  await attachments.check();
  await library.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toHaveValue("");
  await expect(attachments).not.toBeChecked();
  await expect(types.getByText("All", { exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(library.getByText("3 of 3 items")).toBeVisible();
});
