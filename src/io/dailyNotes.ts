import type { Moment } from "moment";
import type { TFile } from "obsidian";
import { getDailyNoteSettings } from "obsidian-daily-notes-interface";

import { createPeriodicNote } from "src/io/createPeriodicNote";
import type { ISettings } from "src/settings";
import { createConfirmationDialog } from "src/ui/modal";

/**
 * Create a Daily Note for a given date.
 */
export async function tryToCreateDailyNote(
  date: Moment,
  inNewSplit: boolean,
  settings: ISettings,
  cb?: (newFile: TFile) => void
): Promise<void> {
  const { workspace } = window.app;
  const baseSettings = getDailyNoteSettings();
  const weekendTemplate = settings?.weekendNoteTemplate?.trim() || "";
  const isWeekend = date.day() === 0 || date.day() === 6;
  const dailyNoteSettings =
    isWeekend && weekendTemplate
      ? { ...baseSettings, template: weekendTemplate }
      : baseSettings;
  const filename = date.format(dailyNoteSettings.format);

  const createFile = async () => {
    const dailyNote = await createPeriodicNote("day", date, dailyNoteSettings);
    if (!dailyNote) {
      return;
    }
    const leaf = inNewSplit
      ? workspace.splitActiveLeaf()
      : workspace.getUnpinnedLeaf();

    await leaf.openFile(dailyNote, { active: true });
    cb?.(dailyNote);
  };

  if (settings.shouldConfirmBeforeCreate) {
    createConfirmationDialog({
      cta: "Create",
      onAccept: createFile,
      text: `File ${filename} does not exist. Would you like to create it?`,
      title: "New Daily Note",
    });
  } else {
    await createFile();
  }
}
