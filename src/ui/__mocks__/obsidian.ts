export class TFile {
  constructor(_vault?: unknown, path?: string) {
    // Real Obsidian's TAbstractFile constructor calls `path.split("/")`,
    // throwing if `new TFile()` is invoked with no path argument.
    if (typeof path !== "string") {
      throw new TypeError(
        "Cannot read properties of undefined (reading 'split')"
      );
    }
  }
}
export class PluginSettingTab {}
export class Modal {}
export class Notice {}
export class WorkspaceLeaf {}
export class FileView {}

export class ItemView {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public app: any;
  public leaf: WorkspaceLeaf;
  public contentEl: HTMLElement;
  private cleanups: Array<() => void> = [];

  constructor(leaf: WorkspaceLeaf) {
    this.leaf = leaf;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.app = (global as any).window?.app;
    this.contentEl = document.createElement("div");
  }

  register(cb: () => void): void {
    this.cleanups.push(cb);
  }

  registerEvent(_eventRef: unknown): void {
    // no-op in tests
  }
}

export interface IMenuItemStub {
  title: string;
  icon: string;
  callback: () => void;
  setTitle: (title: string) => IMenuItemStub;
  setIcon: (icon: string) => IMenuItemStub;
  onClick: (cb: () => void) => IMenuItemStub;
}

export class Menu {
  public static instances: Menu[] = [];
  public items: IMenuItemStub[] = [];
  public shownAt: { x: number; y: number } | null = null;

  constructor(_app?: unknown) {
    Menu.instances.push(this);
  }

  addItem(cb: (item: IMenuItemStub) => void): this {
    const item: IMenuItemStub = {
      title: "",
      icon: "",
      callback: null,
      setTitle(title: string) {
        this.title = title;
        return this;
      },
      setIcon(icon: string) {
        this.icon = icon;
        return this;
      },
      onClick(fn: () => void) {
        this.callback = fn;
        return this;
      },
    };
    cb(item);
    this.items.push(item);
    return this;
  }

  showAtPosition(position: { x: number; y: number }): void {
    this.shownAt = position;
  }
}
export function normalizePath(path: string): string {
  const cleaned = path
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return cleaned || "/";
}
