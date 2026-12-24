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
interface IDomElementInfo {
  cls?: string;
  text?: string;
}

function enhanceObsidianEl<T extends HTMLElement>(el: T): T {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const target = el as any;
  if (!target.empty) {
    target.empty = function () {
      this.innerHTML = "";
    };
  }
  if (!target.createEl) {
    target.createEl = function (
      tag: string,
      info?: string | IDomElementInfo,
      cb?: (child: HTMLElement) => void
    ) {
      const child = enhanceObsidianEl(document.createElement(tag));
      if (typeof info === "string") {
        child.className = info;
      } else if (info) {
        if (info.cls) child.className = info.cls;
        if (info.text !== undefined) child.textContent = info.text;
      }
      this.appendChild(child);
      cb?.(child);
      return child;
    };
  }
  if (!target.createDiv) {
    target.createDiv = function (
      info?: string | IDomElementInfo,
      cb?: (child: HTMLDivElement) => void
    ) {
      return this.createEl("div", info, cb);
    };
  }
  return el;
}

export class PluginSettingTab {
  public app: unknown;
  public containerEl: HTMLElement;

  constructor(app?: unknown, _plugin?: unknown) {
    this.app = app;
    this.containerEl = enhanceObsidianEl(document.createElement("div"));
  }
}

export class Setting {
  public settingEl: HTMLElement;
  public infoEl: HTMLElement;
  public nameEl: HTMLElement;
  public descEl: HTMLElement;
  public controlEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    const parent = enhanceObsidianEl(containerEl);
    this.settingEl = enhanceObsidianEl(document.createElement("div"));
    this.settingEl.className = "setting-item";
    this.infoEl = enhanceObsidianEl(document.createElement("div"));
    this.infoEl.className = "setting-item-info";
    this.nameEl = enhanceObsidianEl(document.createElement("div"));
    this.nameEl.className = "setting-item-name";
    this.descEl = enhanceObsidianEl(document.createElement("div"));
    this.descEl.className = "setting-item-description";
    this.controlEl = enhanceObsidianEl(document.createElement("div"));
    this.controlEl.className = "setting-item-control";

    this.infoEl.appendChild(this.nameEl);
    this.infoEl.appendChild(this.descEl);
    this.settingEl.appendChild(this.infoEl);
    this.settingEl.appendChild(this.controlEl);
    parent.appendChild(this.settingEl);
  }

  setName(name: string): this {
    this.nameEl.textContent = name;
    return this;
  }

  setDesc(desc: string | DocumentFragment): this {
    if (typeof desc === "string") {
      this.descEl.textContent = desc;
    } else {
      this.descEl.innerHTML = "";
      this.descEl.appendChild(desc);
    }
    return this;
  }

  addText(
    cb: (component: {
      inputEl: HTMLInputElement;
      setValue: (val: string) => unknown;
      setPlaceholder: (val: string) => unknown;
      onChange: (fn: (val: string) => unknown) => unknown;
    }) => unknown
  ): this {
    const inputEl = document.createElement("input");
    inputEl.type = "text";
    this.controlEl.appendChild(inputEl);
    const component = {
      inputEl,
      setValue(val: string) {
        inputEl.value = val ?? "";
        return component;
      },
      setPlaceholder(val: string) {
        inputEl.placeholder = val ?? "";
        return component;
      },
      onChange(fn: (val: string) => unknown) {
        inputEl.addEventListener("input", () => fn(inputEl.value));
        return component;
      },
    };
    cb(component);
    return this;
  }

  addToggle(
    cb: (component: {
      toggleEl: HTMLInputElement;
      setValue: (val: boolean) => unknown;
      onChange: (fn: (val: boolean) => unknown) => unknown;
    }) => unknown
  ): this {
    const toggleEl = document.createElement("input");
    toggleEl.type = "checkbox";
    this.controlEl.appendChild(toggleEl);
    const component = {
      toggleEl,
      setValue(val: boolean) {
        toggleEl.checked = Boolean(val);
        return component;
      },
      onChange(fn: (val: boolean) => unknown) {
        toggleEl.addEventListener("change", () => fn(toggleEl.checked));
        return component;
      },
    };
    cb(component);
    return this;
  }

  addDropdown(
    cb: (component: {
      selectEl: HTMLSelectElement;
      addOption: (value: string, display: string) => unknown;
      setValue: (val: string) => unknown;
      onChange: (fn: (val: string) => unknown) => unknown;
    }) => unknown
  ): this {
    const selectEl = document.createElement("select");
    this.controlEl.appendChild(selectEl);
    const component = {
      selectEl,
      addOption(value: string, display: string) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = display;
        selectEl.appendChild(opt);
        return component;
      },
      setValue(val: string) {
        selectEl.value = val ?? "";
        return component;
      },
      onChange(fn: (val: string) => unknown) {
        selectEl.addEventListener("change", () => fn(selectEl.value));
        return component;
      },
    };
    cb(component);
    return this;
  }
}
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
