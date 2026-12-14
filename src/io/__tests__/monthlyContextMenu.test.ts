import moment from "moment";
import { TFile, WorkspaceLeaf } from "obsidian";

import { Menu as MockMenu } from "src/ui/__mocks__/obsidian";
import { settings } from "src/ui/stores";
import CalendarView from "src/view";

function makeTFile(path: string): TFile {
  const parts = path.split("/");
  const name = parts[parts.length - 1];
  return Object.assign(Object.create(TFile.prototype) as TFile, {
    path,
    name,
    basename: name.replace(/\.md$/, ""),
    extension: "md",
  });
}

describe("CalendarView monthly note context menu", () => {
  beforeEach(() => {
    MockMenu.instances = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).moment = moment;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any)._bundledLocaleWeekSpec = { dow: 0 };
  });

  function setupView(existingMonthlyFile: TFile | null) {
    const promptForFileDeletion = jest.fn();
    const workspaceTrigger = jest.fn();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).app = {
      vault: {
        getAbstractFileByPath: (path: string) =>
          existingMonthlyFile && existingMonthlyFile.path === path
            ? existingMonthlyFile
            : null,
        on: () => null,
      },
      workspace: {
        on: () => null,
        trigger: workspaceTrigger,
      },
      fileManager: {
        promptForFileDeletion,
      },
      internalPlugins: {
        plugins: {},
        getPluginById: () => null,
      },
      plugins: {
        getPlugin: () => null,
        plugins: {},
      },
    };

    settings.update((old) => ({
      ...old,
      monthlyNoteFolder: "2 - Periodic Notes",
      monthlyNoteFormat: "YYYY-[M]MM",
    }));

    const view = new CalendarView(new WorkspaceLeaf());
    return { view, promptForFileDeletion, workspaceTrigger };
  }

  test("right-clicking the month title opens the file context menu with Delete when the monthly note exists", async () => {
    const monthlyNote = makeTFile("2 - Periodic Notes/2026-M12.md");
    const { view, promptForFileDeletion, workspaceTrigger } =
      setupView(monthlyNote);

    await view.onOpen();
    // Pin displayed month to December 2026
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (view as any).calendar.$set({
      displayedMonth: moment("2026-12-13", "YYYY-MM-DD"),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const titleEl = ((view as any).contentEl as HTMLElement).querySelector(
      ".nav .title"
    );
    expect(titleEl).not.toBeNull();

    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(event, "pageX", { value: 120 });
    Object.defineProperty(event, "pageY", { value: 45 });

    titleEl.dispatchEvent(event);

    expect(MockMenu.instances).toHaveLength(1);
    const menu = MockMenu.instances[0];
    expect(menu.shownAt).toEqual({ x: 120, y: 45 });
    expect(event.defaultPrevented).toBe(true);
    expect(workspaceTrigger).toHaveBeenCalledWith(
      "file-menu",
      menu,
      monthlyNote,
      "calendar-context-menu",
      null
    );

    const deleteItem = menu.items.find((item) => item.title === "Delete");
    expect(deleteItem).toBeDefined();
    deleteItem.callback();
    expect(promptForFileDeletion).toHaveBeenCalledWith(monthlyNote);
    await view.onClose();
  });

  test("right-clicking the month title does nothing when no monthly note exists", async () => {
    const { view } = setupView(null);
    await view.onOpen();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (view as any).calendar.$set({
      displayedMonth: moment("2026-12-13", "YYYY-MM-DD"),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const titleEl = ((view as any).contentEl as HTMLElement).querySelector(
      ".nav .title"
    );
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });
    titleEl.dispatchEvent(event);

    expect(MockMenu.instances).toHaveLength(0);
    await view.onClose();
  });
});
