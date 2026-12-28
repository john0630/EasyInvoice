import JSZip from "jszip";
import type { EvidenceGroup } from "./taxPack";

export type PackZipData = Blob | Uint8Array | string;

export type PackZipWorkingPaper = {
  filename: string;
  render: () => Promise<PackZipData>;
};

export type PackZipProgress = { done: number; total: number };

export const PACK_ZIP_WORKING_PAPERS_FOLDER = "working-papers";
export const PACK_ZIP_EVIDENCE_FOLDER = "evidence";
export const PACK_ZIP_MISSING_FILE = "missing-files.txt";

export function packZipRoot(ya: number): string {
  return `yisuan-tax-pack-YA${ya}`;
}

export function safeZipSegment(name: string): string {
  const cleaned = name
    .replace(/^.*[\\/]/, "")
    .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : "file";
}

export function evidenceZipFolder(group: Pick<EvidenceGroup, "label">, index: number): string {
  const slug = group.label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${String(index + 1).padStart(2, "0")}-${slug || "files"}`;
}

export function evidenceZipFilename(file: { number: number; filename: string }): string {
  return `${String(file.number).padStart(3, "0")}-${safeZipSegment(file.filename)}`;
}

export function packZipFileCount(
  workingPapers: PackZipWorkingPaper[],
  evidence: Pick<EvidenceGroup, "files">[],
): number {
  return workingPapers.length + evidence.reduce((sum, group) => sum + group.files.length, 0);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function buildPackZip(input: {
  ya: number;
  workingPapers: PackZipWorkingPaper[];
  evidence: EvidenceGroup[];
  fetchEvidence: (fileId: string) => Promise<PackZipData>;
  onProgress?: (progress: PackZipProgress) => void;
}): Promise<{ zip: JSZip; failed: string[] }> {
  const root = packZipRoot(input.ya);
  const zip = new JSZip();
  const failed: string[] = [];
  const total = packZipFileCount(input.workingPapers, input.evidence);
  let done = 0;
  const step = () => {
    done += 1;
    input.onProgress?.({ done, total });
  };

  for (const paper of input.workingPapers) {
    const path = `${PACK_ZIP_WORKING_PAPERS_FOLDER}/${safeZipSegment(paper.filename)}`;
    try {
      zip.file(`${root}/${path}`, await paper.render());
    } catch (error) {
      failed.push(`${path}: ${errorMessage(error)}`);
    }
    step();
  }

  for (const [index, group] of input.evidence.entries()) {
    const folder = `${PACK_ZIP_EVIDENCE_FOLDER}/${evidenceZipFolder(group, index)}`;
    for (const file of group.files) {
      const path = `${folder}/${evidenceZipFilename(file)}`;
      try {
        zip.file(`${root}/${path}`, await input.fetchEvidence(file.id));
      } catch (error) {
        failed.push(`${path}: ${errorMessage(error)}`);
      }
      step();
    }
  }

  if (failed.length > 0) {
    zip.file(
      `${root}/${PACK_ZIP_MISSING_FILE}`,
      [
        "These files could not be added to the pack. Download them from YiSuan and file them",
        "with the rest of this folder.",
        "",
        ...failed,
        "",
      ].join("\n"),
    );
  }

  return { zip, failed };
}
