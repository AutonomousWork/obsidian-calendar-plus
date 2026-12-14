import type { Moment } from "moment";
import { normalizePath, TFile } from "obsidian";
import {
  appHasMonthlyNotesPluginLoaded,
  getMonthlyNoteSettings as getPeriodicMonthlyNoteSettings,
} from "obsidian-daily-notes-interface";
import type { IPeriodicNoteSettings } from "obsidian-daily-notes-interface";

import { DEFAULT_MONTH_FORMAT } from "src/constants";
import { createPeriodicNote } from "src/io/createPeriodicNote";
import type { ISettings } from "src/settings";
import { createConfirmationDialog } from "src/ui/modal";

/**
 * Monthly note settings. The Periodic Notes plugin takes precedence when its
 * monthly notes are enabled; otherwise the Calendar plugin's own settings are used.
 */
export function getMonthlyNoteSettings(
  settings: ISettings
): IPeriodicNoteSettings {
  if (appHasMonthlyNotesPluginLoaded()) {
    return getPeriodicMonthlyNoteSettings();
  }
  return {
    format: settings.monthlyNoteFormat || DEFAULT_MONTH_FORMAT,
    folder: settings.monthlyNoteFolder?.trim() || "",
    template: settings.monthlyNoteTemplate?.trim() || "",
  };
}

function getMonthlyNotePath(date: Moment, settings: ISettings): string {
  const { format, folder } = getMonthlyNoteSettings(settings);
  const filename = date.format(format);
  const withExt = filename.endsWith(".md") ? filename : `${filename}.md`;
  return normalizePath(folder ? `${folder}/${withExt}` : withExt);
}

export function getMonthlyNote(date: Moment, settings: ISettings): TFile {
  const file = window.app.vault.getAbstractFileByPath(
    getMonthlyNotePath(date, settings)
  );
  return file instanceof TFile ? file : null;
}

/**
 * Create a Monthly Note for a given date.
 */
export async function tryToCreateMonthlyNote(
  date: Moment,
  inNewSplit: boolean,
  settings: ISettings,
  cb?: (file: TFile) => void
): Promise<void> {
  const { workspace } = window.app;
  const monthlyNoteSettings = getMonthlyNoteSettings(settings);
  const filename = date.format(monthlyNoteSettings.format);

  const createFile = async () => {
    const monthlyNote = await createPeriodicNote(
      "month",
      date,
      monthlyNoteSettings
    );
    if (!monthlyNote) {
      return;
    }
    const leaf = inNewSplit
      ? workspace.splitActiveLeaf()
      : workspace.getUnpinnedLeaf();

    await leaf.openFile(monthlyNote, { active: true });
    cb?.(monthlyNote);
  };

  if (settings.shouldConfirmBeforeCreate) {
    createConfirmationDialog({
      cta: "Create",
      onAccept: createFile,
      text: `File ${filename} does not exist. Would you like to create it?`,
      title: "New Monthly Note",
    });
  } else {
    await createFile();
  }
}
