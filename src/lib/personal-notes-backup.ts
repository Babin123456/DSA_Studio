import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_BOARD_STROKES,
  MAX_NOTE_TEXT,
  MAX_NOTE_TITLE,
  MAX_STROKE_POINTS,
  visitPersonalNotes,
  type BoardPoint,
  type BoardStroke,
  type NoteAttachment,
  type NoteDraft,
} from "./personal-notes";

const FORMAT = "dsa-studio-personal-notes";
const VERSION = 1;
const BINARY_CHUNK_SIZE = 32768;
const MAX_BACKUP_BYTES = 24 * 1024 * 1024;
const MAX_BACKUP_NOTES = 500;

export class PersonalNotesBackupLimitError extends Error {}

function checkBackupBytes(bytes: number) {
  if (bytes > MAX_BACKUP_BYTES) {
    throw new PersonalNotesBackupLimitError("Notes backups are limited to 24 MiB per file.");
  }
}

function checkBackupNotes(count: number) {
  if (count > MAX_BACKUP_NOTES) {
    throw new PersonalNotesBackupLimitError("Notes backups are limited to 500 items per file.");
  }
}

function invalidBackup(): never {
  throw new Error("This file is not a valid DSA Studio notes backup.");
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) invalidBackup();
  return value as Record<string, unknown>;
}

function text(value: unknown, maxLength: number = Infinity): string {
  if (typeof value !== "string" || value.length > maxLength) invalidBackup();
  return value;
}

async function encodeAttachment(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += BINARY_CHUNK_SIZE) {
    chunks.push(String.fromCharCode(...bytes.subarray(start, start + BINARY_CHUNK_SIZE)));
  }
  return btoa(chunks.join(""));
}

function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

export async function createPersonalNotesBackup(owner: string): Promise<Blob> {
  const header = `{"format":"${FORMAT}","version":${VERSION},"notes":[`;
  const footer = "]}";
  const notes: { updatedAt: number; parts: (string | Blob)[] }[] = [];
  let size = header.length + footer.length;

  await visitPersonalNotes(owner, ({ id, kind, title, text, strokes, attachments, updatedAt }) => {
    checkBackupNotes(notes.length + 1);
    if (notes.length) ++size; // Comma between notes.
    const parts: (string | Blob)[] = [];
    function append(part: string | Blob) {
      // The Blob size is the UTF-8 byte length. Binary parts will be written as base64.
      size += typeof part === "string" ? new Blob([part]).size : base64Length(part.size);
      checkBackupBytes(size);
      parts.push(part);
    }

    append(JSON.stringify({ id, kind, title, text }).slice(0, -1) + ',"strokes":[');
    strokes.forEach((stroke, index) => {
      if (index) append(",");
      append(JSON.stringify(stroke));
    });
    append('],"attachments":[');
    attachments.forEach(({ id, name, blob }, index) => {
      if (index) append(",");
      append(JSON.stringify({ id, name, type: blob.type }).slice(0, -1) + ',"data":"');
      append(blob);
      append('"}');
    });
    append("]}");
    notes.push({ updatedAt, parts });
  });

  const archive = [header];
  for (const [index, note] of notes.sort((a, b) => b.updatedAt - a.updatedAt).entries()) {
    if (index) archive.push(",");
    for (const part of note.parts) {
      archive.push(typeof part === "string" ? part : await encodeAttachment(part));
    }
  }
  archive.push(footer);

  return new Blob(archive, { type: "application/json" });
}

function decodeAttachment(value: unknown): NoteAttachment {
  const attachment = object(value);
  const id = text(attachment.id);
  const name = text(attachment.name);
  const type = text(attachment.type);
  const data = text(attachment.data, base64Length(MAX_ATTACHMENT_BYTES));
  if (!id || !name) invalidBackup();
  const binary = atob(data);
  if (binary.length > MAX_ATTACHMENT_BYTES) invalidBackup();
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return { id, name, blob: new Blob([bytes], { type }) };
}

function readPoint(value: unknown): BoardPoint {
  if (!Array.isArray(value) || value.length !== 2) invalidBackup();
  const [x, y] = value;
  if (
    typeof x !== "number" ||
    !Number.isFinite(x) ||
    x < 0 ||
    x > 1 ||
    typeof y !== "number" ||
    !Number.isFinite(y) ||
    y < 0 ||
    y > 1
  )
    invalidBackup();
  return [x, y];
}

function readStroke(value: unknown): BoardStroke {
  const { tool, width, points } = object(value);
  if (
    tool !== "ink" &&
    tool !== "accent" &&
    tool !== "green" &&
    tool !== "amber" &&
    tool !== "eraser"
  ) {
    invalidBackup();
  }
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0 || width > 1) {
    invalidBackup();
  }
  if (!Array.isArray(points) || points.length < 1 || points.length > MAX_STROKE_POINTS) {
    invalidBackup();
  }
  return { tool, width, points: points.map(readPoint) };
}

function readNote(value: unknown): NoteDraft {
  const note = object(value);
  const id = text(note.id);
  const { kind, strokes, attachments } = note;
  if (!id || (kind !== "note" && kind !== "board")) invalidBackup();
  if (!Array.isArray(strokes) || strokes.length > MAX_BOARD_STROKES) invalidBackup();
  if (!Array.isArray(attachments) || attachments.length > MAX_ATTACHMENTS) invalidBackup();
  const files = attachments.map(decodeAttachment);
  if (files.reduce((total, file) => total + file.blob.size, 0) > MAX_ATTACHMENT_BYTES) {
    invalidBackup();
  }
  if (new Set(files.map((file) => file.id)).size !== files.length) invalidBackup();

  return {
    id,
    kind,
    title: text(note.title, MAX_NOTE_TITLE),
    text: text(note.text, MAX_NOTE_TEXT),
    strokes: strokes.map(readStroke),
    attachments: files,
  };
}

export async function readPersonalNotesBackup(file: Blob): Promise<NoteDraft[]> {
  checkBackupBytes(file.size);
  try {
    const backup = object(JSON.parse(await file.text()));
    if (backup.format !== FORMAT || backup.version !== VERSION || !Array.isArray(backup.notes)) {
      invalidBackup();
    }
    checkBackupNotes(backup.notes.length);
    const notes = backup.notes.map(readNote);
    if (new Set(notes.map((note) => note.id)).size !== notes.length) invalidBackup();
    return notes;
  } catch (error) {
    if (error instanceof PersonalNotesBackupLimitError) throw error;
    return invalidBackup();
  }
}
