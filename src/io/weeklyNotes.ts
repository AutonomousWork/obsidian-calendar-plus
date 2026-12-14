import type { Moment } from "moment";
import type { TFile } from "obsidian";
import { getWeeklyNoteSettings } from "obsidian-daily-notes-interface";

import { createPeriodicNote } from "src/io/createPeriodicNote";
import type { ISettings } from "src/settings";
import { createConfirmationDialog } from "src/ui/modal";

/**
 * Create a Weekly Note for a given date.
 */
export async function tryToCreateWeeklyNote(
  date: Moment,
  inNewSplit: boolean,
  settings: ISettings,
  cb?: (file: TFile) => void
): Promise<void> {
  const { workspace } = window.app;
  const weeklyNoteSettings = getWeeklyNoteSettings();
  const filename = date.format(weeklyNoteSettings.format);

  const createFile = async () => {
    const weeklyNote = await createPeriodicNote(
      "week",
      date,
      weeklyNoteSettings
    );
    if (!weeklyNote) {
      return;
    }
    const leaf = inNewSplit
      ? workspace.splitActiveLeaf()
      : workspace.getUnpinnedLeaf();

    await leaf.openFile(weeklyNote, { active: true });
    cb?.(weeklyNote);
  };

  if (settings.shouldConfirmBeforeCreate) {
    createConfirmationDialog({
      cta: "Create",
      onAccept: createFile,
      text: `File ${filename} does not exist. Would you like to create it?`,
      title: "New Weekly Note",
    });
  } else {
    await createFile();
  }
}
