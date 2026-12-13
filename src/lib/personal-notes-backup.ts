import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_BOARD_STROKES,
  MAX_NOTE_TEXT,
  MAX_NOTE_TITLE,
  MAX_STROKE_POINTS,
  readPersonalNotes,
  type BoardPoint,
  type BoardStroke,
  type NoteAttachment,
  type NoteDraft,
} from "./personal-notes";

const FORMAT = "dsa-studio-personal-notes";
const VERSION = 1;
const BINARY_CHUNK_SIZE = 32768;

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

async function encodeAttachment({ id, name, blob }: NoteAttachment) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += BINARY_CHUNK_SIZE) {
    chunks.push(String.fromCharCode(...bytes.subarray(start, start + BINARY_CHUNK_SIZE)));
  }
  return { id, name, type: blob.type, data: btoa(chunks.join("")) };
}

export async function createPersonalNotesBackup(owner: string): Promise<Blob> {
  const notes = [];
  for (const { id, kind, title, text, strokes, attachments } of await readPersonalNotes(owner)) {
    notes.push({
      id,
      kind,
      title,
      text,
      strokes,
      attachments: await Promise.all(attachments.map(encodeAttachment)),
    });
  }
  return new Blob([JSON.stringify({ format: FORMAT, version: VERSION, notes })], {
    type: "application/json",
  });
}

function decodeAttachment(value: unknown): NoteAttachment {
  const attachment = object(value);
  const id = text(attachment.id);
  const name = text(attachment.name);
  const type = text(attachment.type);
  const data = text(attachment.data, Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4);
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
  try {
    const backup = object(JSON.parse(await file.text()));
    if (backup.format !== FORMAT || backup.version !== VERSION || !Array.isArray(backup.notes)) {
      invalidBackup();
    }
    const notes = backup.notes.map(readNote);
    if (new Set(notes.map((note) => note.id)).size !== notes.length) invalidBackup();
    return notes;
  } catch {
    return invalidBackup();
  }
}
